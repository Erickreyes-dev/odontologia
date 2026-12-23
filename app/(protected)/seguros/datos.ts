import "server-only";

import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import type { Seguro, SeguroFila } from "./schema";

export async function getSeguros(): Promise<SeguroFila[]> {
  const seguros = await prisma.seguro.findMany({
    where: await tenantWhere<Prisma.SeguroWhereInput>(),
    include: { _count: { select: { pacientes: true } } },
    orderBy: { nombre: "asc" },
  });
  return seguros.map((seguro) => ({ id: seguro.id, nombre: seguro.nombre, descripcion: seguro.descripcion ?? "", activo: seguro.activo, pacientes: seguro._count.pacientes }));
}

/** Seguros que se le pueden poner a un paciente. El que ya tiene se incluye aunque esté inactivo. */
export async function getSegurosParaPaciente(actualId?: string | null): Promise<Seguro[]> {
  return prisma.seguro.findMany({
    where: await tenantWhere<Prisma.SeguroWhereInput>(actualId ? { OR: [{ activo: true }, { id: actualId }] } : { activo: true }),
    select: { id: true, nombre: true },
    orderBy: { nombre: "asc" },
  });
}
