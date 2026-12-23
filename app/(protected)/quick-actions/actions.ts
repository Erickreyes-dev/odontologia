"use server";

import { agendarCita } from "@/app/(protected)/citas/agenda-actions";
import { requirePermission } from "@/lib/authz";
import { getSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";

export async function getQuickActionCatalogs() {
  const session = await getSession();
  if (!session?.TenantId) return null;

  const [pacientes, medicos, consultorios] = await Promise.all([
    prisma.paciente.findMany({ where: { tenantId: session.TenantId, activo: true }, select: { id: true, nombre: true, apellido: true }, take: 50 }),
    prisma.medico.findMany({ where: { tenantId: session.TenantId, activo: true }, select: { idEmpleado: true, empleado: { select: { nombre: true, apellido: true } } }, take: 50 }),
    prisma.consultorio.findMany({ where: { tenantId: session.TenantId, activo: true }, select: { id: true, nombre: true }, take: 50 }),
  ]);

  return { pacientes, medicos, consultorios };
}

export async function quickCreatePaciente(input: { nombre: string; apellido: string; identidad: string; telefono?: string }) {
  await requirePermission("crear_pacientes");
  const session = await getSession();
  if (!session?.TenantId) return { success: false as const, error: "Sesión inválida" };

  await prisma.paciente.create({
    data: {
      id: randomUUID(),
      tenantId: session.TenantId,
      nombre: input.nombre,
      apellido: input.apellido,
      identidad: input.identidad,
      telefono: input.telefono || null,
      activo: true,
    },
  });

  revalidatePath("/pacientes");
  return { success: true as const };
}

export async function quickCreateCita(input: { pacienteId: string; medicoId: string; consultorioId: string; fechaHora: string; motivo?: string }) {
  // Mismas reglas que la agenda: hora de la clínica, horario libre y datos de la clínica.
  const [dia = "", hora = ""] = input.fechaHora.split("T");
  const resultado = await agendarCita({
    paciente: { tipo: "registrado", id: input.pacienteId },
    medicoId: input.medicoId,
    consultorioId: input.consultorioId,
    dia,
    hora: hora.slice(0, 5),
    motivo: input.motivo ?? "",
    observacion: "",
    enviarCorreo: false,
  });
  return resultado.success ? { success: true as const } : { success: false as const, error: resultado.error };
}

export async function quickCreateCotizacion(input: { pacienteId: string; total: number; observacion?: string }) {
  await requirePermission("crear_cotizaciones");
  const session = await getSession();
  if (!session?.TenantId) return { success: false as const, error: "Sesión inválida" };

  const paciente = await prisma.paciente.count({ where: { id: input.pacienteId, tenantId: session.TenantId } });
  if (!paciente) return { success: false as const, error: "El paciente no existe en esta clínica." };

  await prisma.cotizacion.create({
    data: {
      id: randomUUID(),
      tenantId: session.TenantId,
      pacienteId: input.pacienteId,
      estado: "borrador",
      total: input.total,
      observacion: input.observacion || null,
    },
  });

  revalidatePath("/cotizaciones");
  return { success: true as const };
}
