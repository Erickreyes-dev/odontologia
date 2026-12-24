import "server-only";

import { diaEnZona } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import type { ReferenciaGuardada } from "@/lib/referencias";
import { tenantWhere } from "@/lib/tenant-query";

/** Quien llama comprueba el permiso. Las referencias de esta clínica que cumplen el filtro, la más reciente primero. */
export async function getReferencias(filtro: { id: string } | { pacienteId: string }, zona: string): Promise<ReferenciaGuardada[]> {
  const referencias = await prisma.referencia.findMany({
    where: await tenantWhere<Prisma.ReferenciaWhereInput>(filtro),
    include: { medico: { select: { numeroColegiado: true, profesion: { select: { nombre: true } }, empleado: { select: { nombre: true, apellido: true } } } } },
    orderBy: { fecha: "desc" },
  });
  return referencias.map(({ id, citaId, fecha, medico, especialidad, dirigidaA, motivo, resumen, urgente, anulada }) => ({
    id, citaId, especialidad, dirigidaA, motivo, resumen, urgente, anulada,
    dia: diaEnZona(fecha, zona),
    medico: `${medico.empleado.nombre} ${medico.empleado.apellido}`.trim(),
    profesion: medico.profesion.nombre,
    colegiado: medico.numeroColegiado,
  }));
}
