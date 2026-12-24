import "server-only";

import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";

export const aCentavos = (monto: unknown) => Math.round(Number(monto) * 100);

/*
 * Candados para que dos personas cobrando a la vez no paguen dos veces lo mismo. Deben ser lo primero de la transacción,
 * antes de leer nada, y siempre en este orden: la orden y luego su financiamiento. No se bloquea la fila de la clínica:
 * la bitácora la lee desde otra conexión en cada cambio y se quedaría esperando.
 */
export async function bloquearFinanciamiento(tx: Prisma.TransactionClient, id: string) {
  const { tenantId } = await getTenantContext();
  await tx.$queryRaw`SELECT id FROM Financiamiento WHERE id = ${id} AND tenantId = ${tenantId} FOR UPDATE`;
}

export async function bloquearOrden(tx: Prisma.TransactionClient, id: string) {
  const { tenantId } = await getTenantContext();
  const [orden] = await tx.$queryRaw<{ financiamientoId: string | null }[]>`
    SELECT financiamientoId FROM OrdenDeCobro WHERE id = ${id} AND tenantId = ${tenantId} FOR UPDATE`;
  if (orden?.financiamientoId) await bloquearFinanciamiento(tx, orden.financiamientoId);
}

/** Bloquea el plan o la cotización que se va a financiar, para que dos personas no lo financien a la vez. */
export async function bloquearPorFinanciar(tx: Prisma.TransactionClient, { planId, cotizacionId }: { planId?: string | null; cotizacionId?: string | null }) {
  const { tenantId } = await getTenantContext();
  if (planId) await tx.$queryRaw`SELECT id FROM PlanTratamiento WHERE id = ${planId} AND tenantId = ${tenantId} FOR UPDATE`;
  if (cotizacionId) await tx.$queryRaw`SELECT id FROM Cotizacion WHERE id = ${cotizacionId} AND tenantId = ${tenantId} FOR UPDATE`;
}

/** Lo que hace falta leer de un plan para saber cuánto queda por financiar. */
export const seleccionPorFinanciar = {
  etapas: { select: { servicios: { select: { precioAplicado: true, cantidad: true, servicio: { select: { precioBase: true } } } } } },
  ordenesCobro: { where: { estado: { not: "ANULADA" }, financiamientoId: null }, select: { monto: true } },
  financiamientos: { where: { estado: { not: "CANCELADO" } }, select: { montoTotal: true } },
} satisfies Prisma.PlanTratamientoSelect;

/** Total del plan menos lo que ya se cobra por otro lado: sus órdenes sueltas y sus otros financiamientos. */
export function porFinanciar(plan: Prisma.PlanTratamientoGetPayload<{ select: typeof seleccionPorFinanciar }>) {
  const total = plan.etapas
    .flatMap((etapa) => etapa.servicios)
    .reduce((suma, { precioAplicado, servicio, cantidad }) => suma + aCentavos(precioAplicado ?? servicio.precioBase) * cantidad, 0);
  const cubierto =
    plan.ordenesCobro.reduce((suma, orden) => suma + aCentavos(orden.monto), 0) +
    plan.financiamientos.reduce((suma, otro) => suma + aCentavos(otro.montoTotal), 0);
  const monto = Math.max(total - cubierto, 0) / 100;
  const financiado = plan.financiamientos.length > 0;
  // Un plan sin precios no tiene total: se puede financiar una vez, con el monto que se escriba.
  return { monto, financiado, disponible: monto > 0 || (total === 0 && !financiado) };
}

/**
 * Cuotas que faltan por cobrar sin contar las que ya tienen una orden pendiente. Una orden de financiamiento
 * se aplica a las primeras cuotas sin pagar, así que esas mismas cuotas se restan para no cobrarlas dos veces.
 */
export function cuotasSinOrden<T extends { numero: number; monto: unknown }>(cuotas: T[], ordenesPendientes: { monto: unknown }[]) {
  let cubierto = ordenesPendientes.reduce((total, orden) => total + aCentavos(orden.monto), 0);
  return [...cuotas]
    .sort((a, b) => a.numero - b.numero)
    .filter((cuota) => {
      const monto = aCentavos(cuota.monto);
      if (cubierto < monto) return true;
      cubierto -= monto;
      return false;
    });
}

/** Cuántas filas tiene "Por cobrar": las órdenes pendientes y los financiamientos con cuotas por cobrar. */
export async function contarPorCobrar(tenantId: string) {
  const [ordenes, financiamientos] = await Promise.all([
    prisma.ordenDeCobro.count({ where: { tenantId, estado: "PENDIENTE" } }),
    prisma.financiamiento.findMany({
      where: { tenantId, estado: { not: "CANCELADO" }, cuotasFinanciamiento: { some: { pagada: false } } },
      select: {
        cuotasFinanciamiento: { where: { pagada: false }, select: { numero: true, monto: true } },
        ordenesCobro: { where: { estado: "PENDIENTE", esAnticipo: false }, select: { monto: true } },
      },
    }),
  ]);
  return ordenes + financiamientos.filter((f) => cuotasSinOrden(f.cuotasFinanciamiento, f.ordenesCobro).length > 0).length;
}
