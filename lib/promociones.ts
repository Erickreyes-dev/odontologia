import type { Prisma } from "@/lib/generated/prisma";

/** Promociones que se pueden usar ahora: activas y dentro de sus fechas, si las tienen. */
export function promocionVigente(ahora = new Date()) {
  return {
    activo: true,
    AND: [{ OR: [{ fechaInicio: null }, { fechaInicio: { lte: ahora } }] }, { OR: [{ fechaFin: null }, { fechaFin: { gte: ahora } }] }],
  } satisfies Prisma.PromocionWhereInput;
}
