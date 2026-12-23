import "server-only";

import { prisma } from "@/lib/prisma";
import { crearHoja, diaDe, type Hoja } from "@/lib/excel/libro";
import { codigo, columnasPaciente, legible, type Exportacion, type Referencias } from "./comun";

const suma = <T>(filas: T[], valor: (fila: T) => unknown) => filas.reduce((total, fila) => total + Number(valor(fila)), 0);

/** Órdenes de cobro, pagos, recibos, financiamientos y cuotas. Lo comparten los dos archivos. */
export async function cargarCobros({ tenantId, ahora, formato }: Exportacion, refs: Referencias) {
  const [ordenes, pagos] = await Promise.all([
    prisma.ordenDeCobro.findMany({
      where: { tenantId },
      orderBy: { fechaEmision: "desc" },
      select: {
        id: true, pacienteId: true, financiamientoId: true, consultaId: true, monto: true, concepto: true, estado: true,
        fechaEmision: true, fechaPago: true,
        planTratamiento: { select: { nombre: true } },
      },
    }),
    prisma.pago.findMany({
      where: { ordenCobro: { tenantId } },
      orderBy: { fechaPago: "desc" },
      select: {
        id: true, ordenCobroId: true, monto: true, metodo: true, referencia: true, fechaPago: true, estado: true, esAbono: true, comentario: true,
        recibo: { select: { numero: true } },
        ingreso: { select: { id: true } },
      },
    }),
  ]);
  const [recibos, reciboDetalles] = await Promise.all([
    prisma.recibo.findMany({
      where: { pago: { ordenCobro: { tenantId } } },
      orderBy: { fechaEmision: "desc" },
      select: {
        id: true, numero: true, fechaEmision: true, tipoConcepto: true, subtotal: true, descuento: true, impuesto: true, total: true,
        saldoAnterior: true, saldoPosterior: true, notas: true,
        pago: { select: { ordenCobroId: true, estado: true } },
        emitidoPor: { select: { usuario: true } },
      },
    }),
    prisma.reciboDetalle.findMany({
      where: { recibo: { pago: { ordenCobro: { tenantId } } } },
      select: { reciboId: true, descripcion: true, cantidad: true, precioUnitario: true, subtotal: true, referenciaTipo: true },
    }),
  ]);
  const [financiamientos, cuotas] = await Promise.all([
    prisma.financiamiento.findMany({
      where: { tenantId },
      orderBy: { fechaInicio: "desc" },
      select: {
        id: true, pacienteId: true, cotizacionId: true, montoTotal: true, anticipo: true, saldo: true, cuotas: true, interes: true,
        fechaInicio: true, fechaFin: true, estado: true,
        planTratamiento: { select: { nombre: true } },
      },
    }),
    prisma.cuotaFinanciamiento.findMany({
      where: { financiamiento: { tenantId } },
      orderBy: { fechaVencimiento: "asc" },
      select: { financiamientoId: true, numero: true, monto: true, fechaVencimiento: true, pagada: true, fechaPago: true, pagoId: true },
    }),
  ]);

  const ordenPorId = new Map(ordenes.map((orden) => [orden.id, orden]));
  const reciboPorId = new Map(recibos.map((recibo) => [recibo.id, recibo]));
  const pagoPorId = new Map(pagos.map((pago) => [pago.id, pago]));
  const financiamientoPorId = new Map(financiamientos.map((financiamiento) => [financiamiento.id, financiamiento]));

  const pagadoPorOrden = new Map<string, number>();
  for (const pago of pagos) {
    if (pago.estado === "REVERTIDO") continue;
    pagadoPorOrden.set(pago.ordenCobroId, (pagadoPorOrden.get(pago.ordenCobroId) ?? 0) + Number(pago.monto));
  }
  const pagadoPorFinanciamiento = new Map<string, number>();
  for (const cuota of cuotas) {
    if (cuota.pagada) pagadoPorFinanciamiento.set(cuota.financiamientoId, (pagadoPorFinanciamiento.get(cuota.financiamientoId) ?? 0) + Number(cuota.monto));
  }

  type Orden = (typeof ordenes)[number];
  type Cuota = (typeof cuotas)[number];
  const pacienteDeOrden = (ordenId: string) => ordenPorId.get(ordenId)?.pacienteId;
  const pagadoDeOrden = (orden: Orden) => pagadoPorOrden.get(orden.id) ?? 0;
  const saldoDeOrden = (orden: Orden) => (orden.estado === "PENDIENTE" ? Math.max(Number(orden.monto) - pagadoDeOrden(orden), 0) : 0);

  const hoy = diaDe(ahora, formato.zonaHoraria).getTime();
  const diasDeAtraso = (cuota: Cuota) => Math.round((hoy - diaDe(cuota.fechaVencimiento, formato.zonaHoraria).getTime()) / 86_400_000);
  const estadoDeCuota = (cuota: Cuota) => {
    if (cuota.pagada) return "Pagada";
    if (financiamientoPorId.get(cuota.financiamientoId)?.estado === "CANCELADO") return "Cancelada";
    return diasDeAtraso(cuota) > 0 ? "Vencida" : "Pendiente";
  };
  const cuotasVencidas = cuotas.filter((cuota) => estadoDeCuota(cuota) === "Vencida");
  const cuotasPendientes = cuotas.filter((cuota) => estadoDeCuota(cuota) === "Pendiente");

  const hojas: Hoja[] = [
    crearHoja("Órdenes de cobro", "Lo que se le ha cobrado a cada paciente, con lo pagado y lo que falta.", ordenes, [
      ...columnasPaciente<Orden>(refs, (o) => o.pacienteId),
      { titulo: "Orden", valor: (o) => codigo(o.id) },
      { titulo: "Fecha de emisión", tipo: "fecha", valor: (o) => o.fechaEmision },
      { titulo: "Concepto", valor: (o) => o.concepto },
      { titulo: "Estado", valor: (o) => legible(o.estado) },
      { titulo: "Monto", tipo: "moneda", valor: (o) => o.monto },
      { titulo: "Pagado", tipo: "moneda", valor: pagadoDeOrden },
      { titulo: "Saldo pendiente", tipo: "moneda", valor: saldoDeOrden },
      { titulo: "Fecha de pago", tipo: "fecha", valor: (o) => o.fechaPago },
      { titulo: "Plan de tratamiento", valor: (o) => o.planTratamiento?.nombre },
      { titulo: "Consulta", valor: (o) => codigo(o.consultaId) },
      { titulo: "Financiamiento", valor: (o) => codigo(o.financiamientoId) },
    ]),
    crearHoja("Pagos", "Pagos recibidos. Los revertidos aparecen, pero no suman en los totales.", pagos, [
      ...columnasPaciente<(typeof pagos)[number]>(refs, (p) => pacienteDeOrden(p.ordenCobroId)),
      { titulo: "Fecha de pago", tipo: "fechaHora", valor: (p) => p.fechaPago },
      { titulo: "Concepto", valor: (p) => ordenPorId.get(p.ordenCobroId)?.concepto },
      { titulo: "Monto", tipo: "moneda", valor: (p) => p.monto },
      { titulo: "Método", valor: (p) => legible(p.metodo) },
      { titulo: "Referencia", valor: (p) => p.referencia },
      { titulo: "Estado", valor: (p) => legible(p.estado) },
      { titulo: "Es abono", tipo: "siNo", valor: (p) => p.esAbono },
      { titulo: "Recibo", valor: (p) => p.recibo?.numero },
      { titulo: "Registrado en ingresos", tipo: "siNo", valor: (p) => p.ingreso !== null },
      { titulo: "Orden", valor: (p) => codigo(p.ordenCobroId) },
      { titulo: "Comentario", valor: (p) => p.comentario },
    ]),
    crearHoja("Recibos", "Recibos emitidos por cada pago.", recibos, [
      ...columnasPaciente<(typeof recibos)[number]>(refs, (r) => pacienteDeOrden(r.pago.ordenCobroId)),
      { titulo: "Recibo", valor: (r) => r.numero },
      { titulo: "Fecha de emisión", tipo: "fechaHora", valor: (r) => r.fechaEmision },
      { titulo: "Tipo", valor: (r) => legible(r.tipoConcepto) },
      { titulo: "Subtotal", tipo: "moneda", valor: (r) => r.subtotal },
      { titulo: "Descuento", tipo: "moneda", valor: (r) => r.descuento },
      { titulo: "Impuesto", tipo: "moneda", valor: (r) => r.impuesto },
      { titulo: "Total", tipo: "moneda", valor: (r) => r.total },
      { titulo: "Saldo anterior", tipo: "moneda", valor: (r) => r.saldoAnterior },
      { titulo: "Saldo posterior", tipo: "moneda", valor: (r) => r.saldoPosterior },
      { titulo: "Pago revertido", tipo: "siNo", valor: (r) => r.pago.estado === "REVERTIDO" },
      { titulo: "Emitido por", valor: (r) => r.emitidoPor?.usuario },
      { titulo: "Notas", valor: (r) => r.notas },
    ]),
    crearHoja("Detalle de recibos", "Líneas de cada recibo.", reciboDetalles, [
      ...columnasPaciente<(typeof reciboDetalles)[number]>(refs, (d) => {
        const recibo = reciboPorId.get(d.reciboId);
        return recibo && pacienteDeOrden(recibo.pago.ordenCobroId);
      }),
      { titulo: "Recibo", valor: (d) => reciboPorId.get(d.reciboId)?.numero },
      { titulo: "Fecha de emisión", tipo: "fecha", valor: (d) => reciboPorId.get(d.reciboId)?.fechaEmision },
      { titulo: "Descripción", valor: (d) => d.descripcion },
      { titulo: "Cantidad", tipo: "numero", valor: (d) => d.cantidad },
      { titulo: "Precio unitario", tipo: "moneda", valor: (d) => d.precioUnitario },
      { titulo: "Subtotal", tipo: "moneda", valor: (d) => d.subtotal },
      { titulo: "Corresponde a", valor: (d) => legible(d.referenciaTipo) },
    ]),
    crearHoja("Financiamientos", "Financiamientos de los pacientes y su saldo.", financiamientos, [
      ...columnasPaciente<(typeof financiamientos)[number]>(refs, (f) => f.pacienteId),
      { titulo: "Financiamiento", valor: (f) => codigo(f.id) },
      { titulo: "Estado", valor: (f) => legible(f.estado) },
      { titulo: "Monto total", tipo: "moneda", valor: (f) => f.montoTotal },
      { titulo: "Anticipo", tipo: "moneda", valor: (f) => f.anticipo },
      { titulo: "Interés", tipo: "porcentaje", valor: (f) => f.interes },
      { titulo: "Número de cuotas", tipo: "numero", valor: (f) => f.cuotas },
      { titulo: "Pagado en cuotas", tipo: "moneda", valor: (f) => pagadoPorFinanciamiento.get(f.id) ?? 0 },
      { titulo: "Saldo", tipo: "moneda", valor: (f) => f.saldo },
      { titulo: "Inicio", tipo: "fecha", valor: (f) => f.fechaInicio },
      { titulo: "Fin", tipo: "fecha", valor: (f) => f.fechaFin },
      { titulo: "Plan de tratamiento", valor: (f) => f.planTratamiento?.nombre },
      { titulo: "Cotización", valor: (f) => codigo(f.cotizacionId) },
    ]),
    crearHoja("Cuotas", "Cuotas de los financiamientos: pagadas, pendientes y vencidas.", cuotas, [
      ...columnasPaciente<Cuota>(refs, (c) => financiamientoPorId.get(c.financiamientoId)?.pacienteId),
      { titulo: "Financiamiento", valor: (c) => codigo(c.financiamientoId) },
      { titulo: "Cuota", tipo: "numero", valor: (c) => c.numero },
      { titulo: "Monto", tipo: "moneda", valor: (c) => c.monto },
      { titulo: "Vencimiento", tipo: "fecha", valor: (c) => c.fechaVencimiento },
      { titulo: "Estado", valor: estadoDeCuota },
      { titulo: "Días de atraso", tipo: "numero", valor: (c) => (estadoDeCuota(c) === "Vencida" ? diasDeAtraso(c) : null) },
      { titulo: "Fecha de pago", tipo: "fecha", valor: (c) => c.fechaPago },
      { titulo: "Recibo", valor: (c) => (c.pagoId ? pagoPorId.get(c.pagoId)?.recibo?.numero : null) },
    ]),
  ];

  return {
    hojas,
    ordenes,
    financiamientos,
    pagadoDeOrden,
    saldoDeOrden,
    totales: {
      pagosRecibidos: suma(pagos.filter((pago) => pago.estado !== "REVERTIDO"), (pago) => pago.monto),
      saldoOrdenes: suma(ordenes, saldoDeOrden),
      cuotasPendientes: suma(cuotasPendientes, (cuota) => cuota.monto),
      cuotasVencidas: suma(cuotasVencidas, (cuota) => cuota.monto),
    },
  };
}
