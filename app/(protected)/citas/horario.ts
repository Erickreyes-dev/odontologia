import "server-only";

import { hora12, horaEnZona } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import { getZonaClinica } from "@/lib/zona-clinica";

export function normalizeAppointmentDate(fechaHora: Date): Date {
  const normalizedDate = new Date(fechaHora);
  normalizedDate.setSeconds(0, 0);
  return normalizedDate;
}

/** El sistema acepta una sola cita por fecha y hora en toda la clínica. Devuelve el motivo si ya está ocupada. */
export async function buscarChoque(fechaHora: Date, excludeId?: string): Promise<string | null> {
  const inicio = normalizeAppointmentDate(fechaHora);
  const cita = await prisma.cita.findFirst({
    where: await tenantWhere<Prisma.CitaWhereInput>({
      fechaHora: { gte: inicio, lt: new Date(inicio.getTime() + 60_000) },
      ...(excludeId && { id: { not: excludeId } }),
    }),
    select: {
      estado: true,
      paciente: { select: { nombre: true, apellido: true } },
      medico: { select: { empleado: { select: { nombre: true, apellido: true } } } },
    },
  });
  if (!cita) return null;

  const hora = hora12(horaEnZona(inicio, await getZonaClinica()));
  const { paciente, medico } = cita;
  return `A las ${hora} ya hay una cita${cita.estado === "cancelada" ? " cancelada" : ""} de ${paciente.nombre} ${paciente.apellido} con ${medico.empleado.nombre} ${medico.empleado.apellido}. El sistema acepta una sola cita por hora en toda la clínica: elige otra hora.`;
}
