import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { MetodoPago, Prisma } from "@/lib/generated/prisma";
import { ensureAccountingCatalogs } from "./catalogs";
import { claveHonorario, HONORARIO_REVERTIDO, recalcularHonorarios } from "./honorarios";

function money(value: unknown) {
  return Number(value ?? 0);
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

  const grupos = await tx.ingreso.findMany({
    where: { tenantId, id: { in: ingresoIds } },
    select: { consultaId: true, pago: { select: { ordenCobro: { select: { financiamientoId: true } } } } },
  });
  await tx.honorarioMedico.deleteMany({ where: { tenantId, ingresoId: { in: ingresoIds } } });
  await tx.ingreso.deleteMany({ where: { tenantId, id: { in: ingresoIds } } });
  // Los demás pagos de la misma consulta o financiamiento pueden cubrir ahora lo que cubría este.
  for (const { consultaId, pago } of grupos) await recalcularHonorarios(tx, tenantId, { consultaId, financiamientoId: pago?.ordenCobro.financiamientoId });
  return conservados;
}

type TiposIngreso = Awaited<ReturnType<typeof ensureAccountingCatalogs>>["tiposIngreso"];

const pagoParaIngreso = {
  id: true, tenantId: true, estado: true, ordenCobroId: true, monto: true, metodo: true, fechaPago: true, comentario: true,
  ordenCobro: {
    select: {
      pacienteId: true, consultaId: true, financiamientoId: true, concepto: true,
      consulta: {
        select: {
          cita: { select: { medicoId: true } },
          _count: { select: { productos: true } },
        },
      },
    },
  },
  ingreso: true,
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

/** Si el ingreso del pago ya tiene los mismos datos, no hace falta volver a escribirlo. */
function estaAlDia(pago: PagoParaIngreso, tiposIngreso: TiposIngreso) {
  const { ingreso } = pago;
  if (!ingreso) return false;
  const datos = datosDeIngreso(pago, tiposIngreso);
  return (Object.keys(datos) as (keyof typeof datos)[]).every((campo) => {
    if (campo === "monto") return money(ingreso.monto) === money(datos.monto);
    if (campo === "fecha") return ingreso.fecha.getTime() === datos.fecha.getTime();
    return ingreso[campo] === datos[campo];
  });
}

/** Pagos cuyo ingreso falta o quedó distinto, del más antiguo al más reciente. */
export async function getPagosPorSincronizar(tenantId: string, tiposIngreso: TiposIngreso) {
  const pagos = await prisma.pago.findMany({
    where: { tenantId, estado: { not: "REVERTIDO" } },
    select: pagoParaIngreso,
    orderBy: [{ fechaPago: "asc" }, { id: "asc" }],
  });
  return pagos.filter((pago) => !estaAlDia(pago, tiposIngreso)).map(({ id, ordenCobroId }) => ({ id, ordenCobroId }));
}

export async function syncIngresoFromPago(pagoId: string, tx: Prisma.TransactionClient = prisma, catalogo?: TiposIngreso) {
  const pago = await tx.pago.findUnique({ where: { id: pagoId }, select: pagoParaIngreso });
  if (!pago?.tenantId || pago.estado === "REVERTIDO") return null;
  const datos = datosDeIngreso(pago, catalogo ?? (await ensureAccountingCatalogs(pago.tenantId, tx)).tiposIngreso);

  const ingreso = await tx.ingreso.upsert({
    where: { pagoId: pago.id },
    update: datos,
    create: { id: randomUUID(), tenantId: pago.tenantId, pagoId: pago.id, ...datos },
  });
  await recalcularHonorarios(tx, pago.tenantId, pago.ordenCobro);
  return ingreso;
}
