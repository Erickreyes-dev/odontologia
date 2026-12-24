"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import { diaEnZona } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { mensajeDeError } from "@/lib/mensaje-error";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import { getTenantContext } from "@/lib/tenant";
import { vacunaSchema, type NuevaVacuna } from "@/lib/vacunas";
import { getZonaClinica } from "@/lib/zona-clinica";

type Resultado = { success: true } | { success: false; error: string };

export async function agregarVacuna(entrada: NuevaVacuna): Promise<Resultado> {
  try {
    await requirePermission("editar_pacientes", "crear_pacientes");
    const { pacienteId, nombre, dosis, dia, lote } = vacunaSchema.parse(entrada);
    const { tenantId } = await getTenantContext();
    const paciente = await prisma.paciente.findFirst({ where: await tenantWhere<Prisma.PacienteWhereInput>({ id: pacienteId }), select: { id: true, fechaNacimiento: true } });
    if (!paciente) return { success: false, error: "El paciente ya no existe." };
    if (dia > diaEnZona(new Date(), await getZonaClinica())) return { success: false, error: "La fecha todavía no llega. Anota la vacuna el día que se ponga." };
    if (paciente.fechaNacimiento && dia < paciente.fechaNacimiento.toISOString().slice(0, 10)) return { success: false, error: "La fecha es anterior al nacimiento del paciente." };
    await prisma.vacuna.create({ data: { id: randomUUID(), tenantId, pacienteId: paciente.id, nombre, dosis: dosis || null, dia: new Date(`${dia}T00:00:00.000Z`), lote: lote || null } });
    revalidatePath(`/pacientes/${paciente.id}/perfil`);
    return { success: true };
  } catch (error) {
    console.error("Error al guardar la vacuna:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo guardar la vacuna. Intenta de nuevo.") };
  }
}

export async function eliminarVacuna(id: string): Promise<Resultado> {
  try {
    await requirePermission("editar_pacientes");
    const vacuna = await prisma.vacuna.findFirst({ where: await tenantWhere<Prisma.VacunaWhereInput>({ id: String(id) }), select: { id: true, pacienteId: true } });
    if (!vacuna) return { success: false, error: "La vacuna ya no existe." };
    await prisma.vacuna.delete({ where: { id: vacuna.id } });
    revalidatePath(`/pacientes/${vacuna.pacienteId}/perfil`);
    return { success: true };
  } catch (error) {
    console.error("Error al eliminar la vacuna:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo eliminar la vacuna. Intenta de nuevo.") };
  }
}
