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
        ordenesCobro: { where: { estado: "PENDIENTE" }, select: { monto: true } },
      },
    }),
  ]);
  return ordenes + financiamientos.filter((f) => cuotasSinOrden(f.cuotasFinanciamiento, f.ordenesCobro).length > 0).length;
}
