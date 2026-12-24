import { prisma } from "@/lib/prisma";

/** Lo único indispensable para agendar la primera cita. El paciente se registra desde la propia cita. */
export async function primerosPasos(tenantId: string) {
  const activos = { tenantId, activo: true };
  const [profesional, consultorio, servicios] = await Promise.all([
    prisma.medico.findFirst({ where: activos, orderBy: { createAt: "asc" }, select: { empleado: { select: { nombre: true, apellido: true } } } }),
    prisma.consultorio.findFirst({ where: activos, orderBy: { createAt: "asc" }, select: { nombre: true } }),
    prisma.servicio.count({ where: activos }),
  ]);
  return {
    profesional: profesional ? `${profesional.empleado.nombre} ${profesional.empleado.apellido}` : null,
    consultorio: consultorio?.nombre ?? null,
    servicios,
    faltan: Number(!profesional) + Number(!consultorio) + Number(!servicios),
  };
}
