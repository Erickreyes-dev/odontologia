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

type Horario = { fechaHora: Date; medicoId: string; consultorioId: string; /** Falta cuando el paciente es nuevo. */ pacienteId?: string };

/**
 * Varias citas pueden empezar a la misma hora, siempre que no compartan doctor, consultorio ni paciente. Las canceladas
 * dejan libre su hora. Devuelve el motivo si no se puede, o null si está libre.
 */
export async function buscarChoque({ fechaHora, medicoId, consultorioId, pacienteId }: Horario, excludeId?: string): Promise<string | null> {
  const inicio = normalizeAppointmentDate(fechaHora);
  const citas = await prisma.cita.findMany({
    where: await tenantWhere<Prisma.CitaWhereInput>({
      fechaHora: { gte: inicio, lt: new Date(inicio.getTime() + 60_000) },
      estado: { not: "cancelada" },
      OR: [{ medicoId }, { consultorioId }, ...(pacienteId ? [{ pacienteId }] : [])],
      ...(excludeId && { id: { not: excludeId } }),
    }),
    select: {
      medicoId: true,
      pacienteId: true,
      paciente: { select: { nombre: true, apellido: true } },
      medico: { select: { empleado: { select: { nombre: true, apellido: true } } } },
      consultorio: { select: { nombre: true } },
    },
  });
  if (citas.length === 0) return null;

  const hora = hora12(horaEnZona(inicio, await getZonaClinica()));
  const nombre = (persona: { nombre: string; apellido: string }) => `${persona.nombre} ${persona.apellido}`;

  const delMedico = citas.find((cita) => cita.medicoId === medicoId);
  if (delMedico) return `${nombre(delMedico.medico.empleado)} ya tiene una cita a las ${hora}, con ${nombre(delMedico.paciente)}. Elige otra hora.`;

  const delPaciente = citas.find((cita) => cita.pacienteId === pacienteId);
  if (delPaciente) return `${nombre(delPaciente.paciente)} ya tiene una cita a las ${hora}, con ${nombre(delPaciente.medico.empleado)}. Elige otra hora.`;

  const [otra] = citas;
  return `${otra.consultorio.nombre} ya está ocupado a las ${hora} por ${nombre(otra.medico.empleado)}. Elige otro consultorio u otra hora.`;
}
