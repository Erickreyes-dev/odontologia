import "server-only";

import { calcularEstadoResultados } from "@/lib/accounting/estado-resultados";
import { prisma } from "@/lib/prisma";
import { crearHoja, type Hoja, type Resumen } from "@/lib/excel/libro";
import { cargarCobros } from "./cobros";
import { cargarReferencias, codigo, columnasPaciente, legible, terminarLibro, type Exportacion } from "./comun";

/** Mes en que las pantallas de Contabilidad cuentan un movimiento: usan la hora del servidor, igual que aquí. */
const mesContable = (fecha: Date) => new Date(Date.UTC(fecha.getFullYear(), fecha.getMonth(), 1));

const suma = <T>(filas: T[], valor: (fila: T) => unknown) => filas.reduce((total, fila) => total + Number(valor(fila)), 0);

export async function exportarContabilidad(exportacion: Exportacion) {
  const { tenantId, puede, impuesto } = exportacion;
  const refs = await cargarReferencias(tenantId);
  const omitidas: string[] = [];
  /** Cada parte respeta su permiso propio, además del permiso del módulo que ya comprobó la ruta. */
  const permitido = (permiso: string, contenido: string) => {
    if (puede(permiso)) return true;
    omitidas.push(contenido);
    return false;
  };

  const [ingresos, egresos, honorarios, consultas] = await Promise.all([
    prisma.ingreso.findMany({
      where: { tenantId },
      orderBy: { fecha: "desc" },
      select: {
        pacienteId: true, medicoId: true, consultaId: true, fecha: true, concepto: true, monto: true, metodoPago: true, comentario: true, origen: true,
        tipoIngreso: { select: { nombre: true } },
        pago: { select: { referencia: true, recibo: { select: { numero: true } } } },
      },
    }),
    prisma.egreso.findMany({
      where: { tenantId },
      orderBy: { fecha: "desc" },
      select: {
        fecha: true, descripcionManual: true, cantidad: true, metodoPago: true, monto: true, comentario: true, consultaId: true, esAutomatico: true,
        referenciaTipo: true, productoId: true, servicioId: true,
        tipoEgreso: { select: { nombre: true, categoriaEstadoResultados: true } },
        descripcionEgreso: { select: { nombre: true } },
        equipo: { select: { nombre: true } },
        consulta: { select: { cita: { select: { pacienteId: true } } } },
      },
    }),
    prisma.honorarioMedico.findMany({
      where: { tenantId },
      orderBy: { fechaGenerado: "desc" },
      select: {
        medicoId: true, pacienteId: true, consultaId: true, servicioId: true, totalServicio: true, porcentaje: true, comision: true, estado: true,
        comentario: true, fechaGenerado: true, fechaLiquidado: true,
        ingreso: { select: { fecha: true, pago: { select: { fechaPago: true } } } },
      },
    }),
    prisma.consulta.findMany({ where: { tenantId, fechaConsulta: { not: null } }, select: { fechaConsulta: true } }),
  ]);

  type Ingreso = (typeof ingresos)[number];
  type Egreso = (typeof egresos)[number];
  type Honorario = (typeof honorarios)[number];
  const esHonorario = (egreso: Egreso) => egreso.referenciaTipo === "HONORARIO";
  /** El estado de resultados cuenta un honorario liquidado en el mes del pago del paciente. */
  const mesDeHonorario = ({ estado, ingreso }: Honorario) =>
    estado === "LIQUIDADO" && ingreso.pago ? mesContable(ingreso.pago.fechaPago) : null;

  const hojas: Hoja[] = [];
  const datos: Resumen["datos"] = [];
  const total = (etiqueta: string, valor: number) => datos.push({ etiqueta, valor, tipo: "moneda" });

  if (permitido("ver_estado_resultados", "estado de resultados")) {
    const meses = new Map<number, { ingresos: Ingreso[]; egresos: Egreso[]; honorarios: Honorario[]; pacientesAtendidos: number }>();
    const mesDe = (mes: Date) => {
      const clave = mes.getTime();
      let datosMes = meses.get(clave);
      if (!datosMes) meses.set(clave, (datosMes = { ingresos: [], egresos: [], honorarios: [], pacientesAtendidos: 0 }));
      return datosMes;
    };
    for (const ingreso of ingresos) mesDe(mesContable(ingreso.fecha)).ingresos.push(ingreso);
    for (const egreso of egresos) if (!esHonorario(egreso)) mesDe(mesContable(egreso.fecha)).egresos.push(egreso);
    for (const honorario of honorarios) {
      const mes = mesDeHonorario(honorario);
      if (mes) mesDe(mes).honorarios.push(honorario);
    }
    for (const { fechaConsulta } of consultas) if (fechaConsulta) mesDe(mesContable(fechaConsulta)).pacientesAtendidos += 1;

    const resultados = [...meses.entries()]
      .sort(([a], [b]) => b - a)
      .map(([mes, movimientos]) => ({ mes: new Date(mes), ...calcularEstadoResultados({ ...movimientos, impuestoConfiguracion: impuesto }) }));
    const detalle = resultados.flatMap((r) => [
      { mes: r.mes, grupo: "Ingresos", tipo: "Ingreso por servicios", monto: r.ingresosServicios },
      { mes: r.mes, grupo: "Ingresos", tipo: "Otros ingresos", monto: r.otrosIngresos },
      { mes: r.mes, grupo: "Costos", tipo: "Honorarios", monto: r.honorariosMedicos },
      ...([
        ["Costos", r.costosPorTipo],
        ["Gastos de operación", r.gastosOperacionPorTipo],
        ["Gastos financieros", r.gastosFinancierosPorTipo],
        ["Impuestos", r.impuestosPorTipo],
      ] as const).flatMap(([grupo, tipos]) => Object.entries(tipos).map(([tipo, monto]) => ({ mes: r.mes, grupo, tipo, monto }))),
      { mes: r.mes, grupo: "Impuestos", tipo: `${impuesto.nombre} (${impuesto.tasa}%)`, monto: r.impuestoCalculado },
    ]).filter((fila) => fila.monto !== 0);

    hojas.push(
      crearHoja("Estado de resultados", "Una fila por mes, con los mismos cálculos que la pantalla.", resultados, [
        { titulo: "Mes", tipo: "mes", valor: (r) => r.mes },
        { titulo: "Ingreso por servicios", tipo: "moneda", valor: (r) => r.ingresosServicios },
        { titulo: "Otros ingresos", tipo: "moneda", valor: (r) => r.otrosIngresos },
        { titulo: "Total de ingresos", tipo: "moneda", valor: (r) => r.totalIngresos },
        { titulo: "Honorarios", tipo: "moneda", valor: (r) => r.honorariosMedicos },
        { titulo: "Otros costos", tipo: "moneda", valor: (r) => r.costos - r.honorariosMedicos },
        { titulo: "Total de costos", tipo: "moneda", valor: (r) => r.costos },
        { titulo: "Utilidad bruta", tipo: "moneda", valor: (r) => r.utilidadBruta },
        { titulo: "Gastos de operación", tipo: "moneda", valor: (r) => r.gastosOperacion },
        { titulo: "Utilidad operativa", tipo: "moneda", valor: (r) => r.utilidadOperativa },
        { titulo: "Gastos financieros", tipo: "moneda", valor: (r) => r.gastosFinancieros },
        { titulo: "Utilidad antes de impuestos", tipo: "moneda", valor: (r) => r.utilidadAntesImpuestos },
        { titulo: "Impuestos registrados", tipo: "moneda", valor: (r) => r.impuestosRegistrados },
        { titulo: impuesto.activo ? `${impuesto.nombre} (${impuesto.tasa}%)` : "Impuesto calculado", tipo: "moneda", valor: (r) => r.impuestoCalculado },
        { titulo: "Total de impuestos", tipo: "moneda", valor: (r) => r.impuestos },
        { titulo: "Utilidad neta", tipo: "moneda", valor: (r) => r.utilidadNeta },
        { titulo: "Margen bruto", tipo: "porcentaje", valor: (r) => r.indicadores.margenBruto },
        { titulo: "Margen operativo", tipo: "porcentaje", valor: (r) => r.indicadores.margenOperativo },
        { titulo: "Margen neto", tipo: "porcentaje", valor: (r) => r.indicadores.margenNeto },
        { titulo: "Pacientes atendidos", tipo: "numero", valor: (r) => r.pacientesAtendidos },
        { titulo: "Ticket promedio", tipo: "moneda", valor: (r) => r.ticketPromedio },
      ]),
      crearHoja("Resultados por tipo", "Los mismos meses, separados por tipo de ingreso y de gasto.", detalle, [
        { titulo: "Mes", tipo: "mes", valor: (d) => d.mes },
        { titulo: "Grupo", valor: (d) => d.grupo },
        { titulo: "Tipo", valor: (d) => d.tipo },
        { titulo: "Monto", tipo: "moneda", valor: (d) => d.monto },
      ]),
    );
    total("Utilidad neta acumulada", suma(resultados, (r) => r.utilidadNeta));
  }

  if (permitido("ver_ingresos", "ingresos")) {
    total("Total de ingresos", suma(ingresos, (i) => i.monto));
    hojas.push(
      crearHoja("Ingresos", "Ingresos manuales y los que vienen de pagos.", ingresos, [
        { titulo: "Fecha", tipo: "fecha", valor: (i) => i.fecha },
        { titulo: "Mes contable", tipo: "mes", valor: (i) => mesContable(i.fecha) },
        { titulo: "Tipo", valor: (i) => i.tipoIngreso.nombre },
        { titulo: "Concepto", valor: (i) => i.concepto },
        { titulo: "Monto", tipo: "moneda", valor: (i) => i.monto },
        { titulo: "Método de pago", valor: (i) => legible(i.metodoPago) },
        ...columnasPaciente<Ingreso>(refs, (i) => i.pacienteId),
        { titulo: "Doctor", valor: (i) => refs.medico(i.medicoId) },
        { titulo: "Origen", valor: (i) => legible(i.origen) },
        { titulo: "Recibo", valor: (i) => i.pago?.recibo?.numero },
        { titulo: "Referencia del pago", valor: (i) => i.pago?.referencia },
        { titulo: "Consulta", valor: (i) => codigo(i.consultaId) },
        { titulo: "Comentario", valor: (i) => i.comentario },
      ]),
    );
  }

  if (permitido("ver_egresos", "egresos")) {
    total("Total de egresos", suma(egresos, (e) => e.monto));
    hojas.push(
      crearHoja("Egresos", "Gastos, compras y honorarios pagados.", egresos, [
        { titulo: "Fecha", tipo: "fecha", valor: (e) => e.fecha },
        { titulo: "Mes contable", tipo: "mes", valor: (e) => mesContable(e.fecha) },
        { titulo: "Tipo", valor: (e) => e.tipoEgreso.nombre },
        { titulo: "Grupo en el estado de resultados", valor: (e) => (esHonorario(e) ? "Honorarios" : legible(e.tipoEgreso.categoriaEstadoResultados)) },
        {
          titulo: "Descripción",
          valor: (e) =>
            e.descripcionEgreso?.nombre ?? refs.producto(e.productoId) ?? refs.servicio(e.servicioId) ?? e.equipo?.nombre ?? e.descripcionManual
            ?? (esHonorario(e) ? "Honorario médico" : null),
        },
        { titulo: "Cantidad", tipo: "numero", valor: (e) => e.cantidad },
        { titulo: "Monto", tipo: "moneda", valor: (e) => e.monto },
        { titulo: "Método de pago", valor: (e) => legible(e.metodoPago) },
        { titulo: "Producto", valor: (e) => refs.producto(e.productoId) },
        { titulo: "Servicio", valor: (e) => refs.servicio(e.servicioId) },
        { titulo: "Equipo", valor: (e) => e.equipo?.nombre },
        ...columnasPaciente<Egreso>(refs, (e) => e.consulta?.cita.pacienteId),
        { titulo: "Consulta", valor: (e) => codigo(e.consultaId) },
        { titulo: "Automático", tipo: "siNo", valor: (e) => e.esAutomatico },
        { titulo: "Comentario", valor: (e) => e.comentario },
      ]),
    );
  }

  if (permitido("ver_honorarios", "honorarios médicos")) {
    total("Honorarios pendientes de liquidar", suma(honorarios.filter((h) => h.estado === "PENDIENTE"), (h) => h.comision));
    total("Honorarios liquidados", suma(honorarios.filter((h) => h.estado === "LIQUIDADO"), (h) => h.comision));
    hojas.push(
      crearHoja("Honorarios médicos", "Comisión de cada doctor por servicio.", honorarios, [
        { titulo: "Doctor", valor: (h) => refs.medico(h.medicoId) },
        ...columnasPaciente<Honorario>(refs, (h) => h.pacienteId),
        { titulo: "Servicio", valor: (h) => refs.servicio(h.servicioId) },
        { titulo: "Total del servicio", tipo: "moneda", valor: (h) => h.totalServicio },
        { titulo: "Porcentaje", tipo: "porcentaje", valor: (h) => h.porcentaje },
        { titulo: "Comisión", tipo: "moneda", valor: (h) => h.comision },
        { titulo: "Estado", valor: (h) => legible(h.estado) },
        { titulo: "Generado el", tipo: "fecha", valor: (h) => h.fechaGenerado },
        { titulo: "Pago del paciente", tipo: "fecha", valor: (h) => h.ingreso.pago?.fechaPago ?? h.ingreso.fecha },
        { titulo: "Liquidado el", tipo: "fecha", valor: (h) => h.fechaLiquidado },
        { titulo: "Mes contable", tipo: "mes", valor: mesDeHonorario },
        { titulo: "Consulta", valor: (h) => codigo(h.consultaId) },
        { titulo: "Comentario", valor: (h) => h.comentario },
      ]),
    );
  }

  if (permitido("ver_pagos", "órdenes de cobro, pagos, recibos y financiamientos")) {
    const cobros = await cargarCobros(exportacion, refs);
    hojas.push(...cobros.hojas);
    total("Pagos recibidos", cobros.totales.pagosRecibidos);
    total("Saldo pendiente en órdenes de cobro", cobros.totales.saldoOrdenes);
    total("Cuotas por vencer", cobros.totales.cuotasPendientes);
    total("Cuotas vencidas", cobros.totales.cuotasVencidas);
  }

  if (permitido("ver_equipos_instrumentos", "equipos e instrumentos")) {
    const equipos = await prisma.equipoInstrumento.findMany({
      where: { tenantId },
      orderBy: { nombre: "asc" },
      select: { nombre: true, descripcion: true, cantidad: true, costoTotal: true, activo: true, createAt: true },
    });
    hojas.push(
      crearHoja("Equipos e instrumentos", "Equipos de la clínica y su costo.", equipos, [
        { titulo: "Equipo", valor: (e) => e.nombre },
        { titulo: "Descripción", valor: (e) => e.descripcion },
        { titulo: "Cantidad", tipo: "numero", valor: (e) => e.cantidad },
        { titulo: "Costo total", tipo: "moneda", valor: (e) => e.costoTotal },
        { titulo: "Estado", valor: (e) => (e.activo ? "Activo" : "Inactivo") },
        { titulo: "Registrado el", tipo: "fecha", valor: (e) => e.createAt },
      ]),
    );
  }

  if (permitido("ver_catalogos_contables", "catálogos contables")) {
    const [tiposIngreso, tiposEgreso] = await Promise.all([
      prisma.tipoIngreso.findMany({ where: { tenantId }, orderBy: { nombre: "asc" }, select: { nombre: true, descripcion: true, activo: true } }),
      prisma.tipoEgreso.findMany({
        where: { tenantId },
        orderBy: { nombre: "asc" },
        select: {
          nombre: true, categoriaEstadoResultados: true, activo: true,
          descripciones: { orderBy: { nombre: "asc" }, select: { nombre: true, activo: true } },
        },
      }),
    ]);
    const catalogo = [
      ...tiposIngreso.map((t) => ({ clase: "Ingreso", tipo: t.nombre, grupo: "Ingresos", detalle: t.descripcion, activo: t.activo })),
      ...tiposEgreso.flatMap((t) => {
        const base = { clase: "Egreso", tipo: t.nombre, grupo: legible(t.categoriaEstadoResultados) };
        return [
          { ...base, detalle: null, activo: t.activo },
          ...t.descripciones.map((d) => ({ ...base, detalle: d.nombre, activo: t.activo && d.activo })),
        ];
      }),
    ];
    hojas.push(
      crearHoja("Catálogos", "Tipos de ingreso y de egreso con sus descripciones.", catalogo, [
        { titulo: "Clase", valor: (c) => c.clase },
        { titulo: "Tipo", valor: (c) => c.tipo },
        { titulo: "Grupo en el estado de resultados", valor: (c) => c.grupo },
        { titulo: "Descripción", valor: (c) => c.detalle },
        { titulo: "Activo", tipo: "siNo", valor: (c) => c.activo },
      ]),
    );
  }

  const facturas = await prisma.tenantInvoice.findMany({
    // "iniciada" es un pago que se abrió y no se completó: tampoco se muestra en la pantalla de facturación.
    where: { tenantId, estado: { not: "iniciada" } },
    orderBy: { fechaFacturacion: "desc" },
    select: {
      numeroFactura: true, fechaFacturacion: true, fechaPago: true, periodoPlan: true, estado: true, moneda: true, monto: true, subtotal: true,
      impuesto: true, total: true, descripcion: true,
      paquete: { select: { nombre: true } },
    },
  });
  hojas.push(
    crearHoja("Suscripción Medisoft", "Facturas de la suscripción a este sistema, en su propia moneda.", facturas, [
      { titulo: "Factura", valor: (f) => f.numeroFactura },
      { titulo: "Fecha", tipo: "fecha", valor: (f) => f.fechaFacturacion },
      { titulo: "Paquete", valor: (f) => f.paquete.nombre },
      { titulo: "Período", valor: (f) => legible(f.periodoPlan) },
      { titulo: "Estado", valor: (f) => legible(f.estado) },
      { titulo: "Moneda", valor: (f) => f.moneda },
      { titulo: "Subtotal", tipo: "numero", valor: (f) => f.subtotal },
      { titulo: "Impuesto", tipo: "numero", valor: (f) => f.impuesto },
      { titulo: "Total", tipo: "numero", valor: (f) => f.total ?? f.monto },
      { titulo: "Fecha de pago", tipo: "fecha", valor: (f) => f.fechaPago },
      { titulo: "Descripción", valor: (f) => f.descripcion },
    ]),
  );

  return terminarLibro(exportacion, {
    archivo: "contabilidad",
    titulo: "Información completa de contabilidad",
    alcance: "Todo el historial de la clínica. No depende del mes elegido en la pantalla: para ver un período, filtra por la columna Mes contable o Fecha.",
    hojas,
    datos,
    omitidas,
    notas: [
      "Mes contable es el mes en que el movimiento cuenta en el estado de resultados. Un cobro hecho la última noche del mes puede contar en el mes siguiente, igual que en la pantalla.",
      "Un honorario liquidado cuenta en el mes del pago del paciente. Su egreso automático no se suma otra vez, por eso el total de egresos no coincide con los gastos del estado de resultados.",
      "Los abonos no pasan a ingresos hasta completar la orden: por eso los pagos recibidos pueden ser mayores que los ingresos.",
      "Las facturas de la suscripción a Medisoft son informativas y no se suman en ningún total.",
      "Los códigos como #1a2b3c4d unen una hoja con otra, por ejemplo una cuota con su financiamiento.",
    ],
  });
}
