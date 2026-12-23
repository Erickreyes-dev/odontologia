import { createHash, randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { MetodoPago, Prisma } from "@/lib/generated/prisma";
import { ensureAccountingCatalogs } from "./catalogs";

function money(value: unknown) {
  return Number(value ?? 0);
}

const HONORARIO_REVERTIDO = "HONORARIO_REVERTIDO";

/** Identifica el honorario de un doctor por un servicio de una consulta, aunque el pago del paciente se registre otra vez. */
function claveHonorario(consultaId: string, medicoId: string, servicioId: string) {
  return createHash("sha256").update([consultaId, medicoId, servicioId].join("|")).digest("hex").slice(0, 36);
}

/**
 * Quita ingresos y los honorarios que generaron. Si un honorario ya se le pagó al doctor, ese dinero ya salió: el gasto se
 * conserva como uno normal, que se puede editar o borrar. Si el paciente vuelve a pagar, se une otra vez a su honorario.
 */
export async function quitarIngresos(tx: Prisma.TransactionClient, tenantId: string, ingresoIds: string[]) {
  const conservados: { doctor: string; monto: number }[] = [];
  if (!ingresoIds.length) return conservados;

  const honorarios = await tx.honorarioMedico.findMany({
    where: { tenantId, ingresoId: { in: ingresoIds } },
    include: { medico: { include: { empleado: true } }, paciente: true, servicio: true },
  });
  for (const honorario of honorarios) {
    const gastos = { tenantId, referenciaTipo: "HONORARIO", referenciaId: honorario.id };
    if (honorario.estado !== "LIQUIDADO") {
      await tx.egreso.deleteMany({ where: gastos });
      continue;
    }
    const { consultaId, medicoId, servicioId, paciente, servicio } = honorario;
    const doctor = `${honorario.medico.empleado.nombre} ${honorario.medico.empleado.apellido}`;
    const detalle = [`Honorario de ${doctor}`, servicio?.nombre, paciente && `paciente ${paciente.nombre} ${paciente.apellido}`].filter(Boolean).join(", ");
    for (const gasto of await tx.egreso.findMany({ where: gastos })) {
      await tx.egreso.update({
        where: { id: gasto.id },
        data: {
          esAutomatico: false,
          descripcionManual: `${detalle.slice(0, 132)} (pago revertido)`,
          referenciaTipo: consultaId && servicioId ? HONORARIO_REVERTIDO : null,
          referenciaId: consultaId && servicioId ? claveHonorario(consultaId, medicoId, servicioId) : null,
        },
      });
      conservados.push({ doctor, monto: money(gasto.monto) });
    }
  }

  await tx.honorarioMedico.deleteMany({ where: { tenantId, ingresoId: { in: ingresoIds } } });
  await tx.ingreso.deleteMany({ where: { tenantId, id: { in: ingresoIds } } });
  return conservados;
}

const redondear = (monto: number) => Math.round(monto * 100) / 100;

export const calcularComision = (totalServicio: unknown, porcentaje: unknown) => redondear((money(totalServicio) * money(porcentaje)) / 100);

/** Lo cobrado por un servicio en la consulta, menos su laboratorio. Sale del detalle, porque el precio puede cambiarse en la consulta. */
export function totalParaHonorario(
  consulta: {
    detalles: { servicioId: string; precioAplicado: unknown; cantidad: number }[];
    egresos: { servicioId: string | null; monto: unknown }[];
  },
  servicioId: string
) {
  const cobrado = consulta.detalles.filter((d) => d.servicioId === servicioId).reduce((total, d) => total + money(d.precioAplicado) * d.cantidad, 0);
  const laboratorio = consulta.egresos.filter((e) => e.servicioId === servicioId).reduce((total, e) => total + money(e.monto), 0);
  return redondear(Math.max(cobrado - laboratorio, 0));
}

/**
 * Crea los honorarios que falten y actualiza el total de los pendientes. El porcentaje del catálogo solo se usa al crearlos,
 * porque después pudo ajustarse a mano. Lo liquidado no se toca: ese dinero ya se le pagó al doctor.
 */
export async function regenerateHonorariosForIngreso(ingresoId: string, tx: Prisma.TransactionClient = prisma) {
  const ingreso = await tx.ingreso.findUnique({
    where: { id: ingresoId },
    include: {
      honorarios: true,
      consulta: {
        include: {
          cita: true,
          detalles: { include: { servicio: { include: { medicosServicios: true } } } },
          egresos: { where: { servicioId: { not: null } }, select: { servicioId: true, monto: true } },
        },
      },
    },
  });
  if (!ingreso?.tenantId || !ingreso.consultaId || !ingreso.consulta) return;
  const { tenantId, consultaId, pacienteId, consulta } = ingreso;
  const medicoId = ingreso.medicoId || consulta.cita.medicoId;

  for (const servicioId of new Set(consulta.detalles.map((d) => d.servicioId))) {
    const totalServicio = totalParaHonorario(consulta, servicioId);
    const existente = ingreso.honorarios.find((h) => h.medicoId === medicoId && h.servicioId === servicioId);
    if (existente) {
      await tx.honorarioMedico.updateMany({
        where: { id: existente.id, estado: { not: "LIQUIDADO" } },
        data: { totalServicio, comision: calcularComision(totalServicio, existente.porcentaje), pacienteId, consultaId },
      });
      continue;
    }

    const servicio = consulta.detalles.find((d) => d.servicioId === servicioId)?.servicio;
    const porcentaje = money(servicio?.medicosServicios.find((ms) => ms.medicoId === medicoId)?.porcentajeHonorario);
    const comision = calcularComision(totalServicio, porcentaje);
    const datos = { id: randomUUID(), tenantId, ingresoId, medicoId, pacienteId, consultaId, servicioId, totalServicio };

    const yaPagado = await tx.egreso.findFirst({
      where: { tenantId, referenciaTipo: HONORARIO_REVERTIDO, referenciaId: claveHonorario(consultaId, medicoId, servicioId) },
    });
    if (!yaPagado) {
      await tx.honorarioMedico.create({ data: { ...datos, porcentaje, comision, estado: "PENDIENTE" } });
      continue;
    }

    // El doctor ya cobró este honorario antes de que se revirtiera el pago: se respeta lo que se le pagó.
    const pagado = money(yaPagado.monto);
    const porcentajePagado = comision === pagado || totalServicio === 0 ? porcentaje : Math.min(redondear((pagado / totalServicio) * 100), 100);
    await tx.honorarioMedico.create({
      data: { ...datos, porcentaje: porcentajePagado, comision: pagado, estado: "LIQUIDADO", fechaLiquidado: yaPagado.fecha },
    });
    await tx.egreso.update({
      where: { id: yaPagado.id },
      data: { esAutomatico: true, descripcionManual: null, referenciaTipo: "HONORARIO", referenciaId: datos.id },
    });
  }
}

export async function regenerateHonorariosForConsulta(consultaId: string, tx: Prisma.TransactionClient = prisma) {
  const ingresos = await tx.ingreso.findMany({
    where: { consultaId },
    select: { id: true },
  });

  for (const ingreso of ingresos) {
    await regenerateHonorariosForIngreso(ingreso.id, tx);
  }
}

type TiposIngreso = Awaited<ReturnType<typeof ensureAccountingCatalogs>>["tiposIngreso"];

const pagoParaIngreso = {
  id: true, tenantId: true, estado: true, esAbono: true, ordenCobroId: true, monto: true, metodo: true, fechaPago: true, comentario: true,
  ordenCobro: {
    select: {
      pacienteId: true, consultaId: true, concepto: true,
      consulta: {
        select: {
          cita: { select: { medicoId: true } },
          _count: { select: { productos: true } },
          detalles: { select: { servicioId: true, precioAplicado: true, cantidad: true } },
          egresos: { where: { servicioId: { not: null } }, select: { servicioId: true, monto: true } },
        },
      },
    },
  },
  ingreso: { include: { honorarios: { select: { medicoId: true, servicioId: true, estado: true, totalServicio: true } } } },
} satisfies Prisma.PagoSelect;

type PagoParaIngreso = Prisma.PagoGetPayload<{ select: typeof pagoParaIngreso }>;

/** Los datos que debe tener el ingreso de un pago. */
function datosDeIngreso(pago: PagoParaIngreso, tiposIngreso: TiposIngreso) {
  const { consulta, pacienteId, consultaId, concepto } = pago.ordenCobro;
  const tipoServicio = tiposIngreso.find((t) => t.nombre === "Servicio") ?? tiposIngreso[0];
  const tipoProducto = tiposIngreso.find((t) => t.nombre === "Producto") ?? tipoServicio;
  return {
    tipoIngresoId: consulta?._count.productos && !consulta.cita ? tipoProducto.id : tipoServicio.id,
    pacienteId, medicoId: consulta?.cita.medicoId ?? null, consultaId,
    fecha: pago.fechaPago, concepto, monto: pago.monto, metodoPago: pago.metodo as MetodoPago,
    comentario: pago.comentario, origen: "PAGO", editable: true,
  };
}

/** Si el ingreso del pago ya tiene los mismos datos y todos sus honorarios, no hace falta volver a escribirlo. */
function estaAlDia(pago: PagoParaIngreso, tiposIngreso: TiposIngreso) {
  const { ingreso, ordenCobro: { consulta } } = pago;
  if (!ingreso) return false;
  const datos = datosDeIngreso(pago, tiposIngreso);
  const iguales = (Object.keys(datos) as (keyof typeof datos)[]).every((campo) => {
    if (campo === "monto") return money(ingreso.monto) === money(datos.monto);
    if (campo === "fecha") return ingreso.fecha.getTime() === datos.fecha.getTime();
    return ingreso[campo] === datos[campo];
  });
  if (!iguales || !consulta) return iguales;
  return [...new Set(consulta.detalles.map((d) => d.servicioId))].every((servicioId) => {
    const honorario = ingreso.honorarios.find((h) => h.medicoId === consulta.cita.medicoId && h.servicioId === servicioId);
    return honorario && (honorario.estado === "LIQUIDADO" || money(honorario.totalServicio) === totalParaHonorario(consulta, servicioId));
  });
}

/** Pagos cuyo ingreso falta o quedó distinto, del más antiguo al más reciente. */
export async function getPagosPorSincronizar(tenantId: string, tiposIngreso: TiposIngreso) {
  const pagos = await prisma.pago.findMany({
    where: { tenantId, estado: { not: "REVERTIDO" }, esAbono: false },
    select: pagoParaIngreso,
    orderBy: [{ fechaPago: "asc" }, { id: "asc" }],
  });
  return pagos.filter((pago) => !estaAlDia(pago, tiposIngreso)).map(({ id, ordenCobroId }) => ({ id, ordenCobroId }));
}

export async function syncIngresoFromPago(pagoId: string, tx: Prisma.TransactionClient = prisma, catalogo?: TiposIngreso) {
  const pago = await tx.pago.findUnique({ where: { id: pagoId }, select: pagoParaIngreso });
  if (!pago?.tenantId || pago.esAbono || pago.estado === "REVERTIDO") return null;
  const datos = datosDeIngreso(pago, catalogo ?? (await ensureAccountingCatalogs(pago.tenantId, tx)).tiposIngreso);

  const ingreso = await tx.ingreso.upsert({
    where: { pagoId: pago.id },
    update: datos,
    create: { id: randomUUID(), tenantId: pago.tenantId, pagoId: pago.id, ...datos },
  });
  await regenerateHonorariosForIngreso(ingreso.id, tx);
  return ingreso;
}
