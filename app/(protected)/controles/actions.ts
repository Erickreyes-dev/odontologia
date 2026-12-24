"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import type { Prisma } from "@/lib/generated/prisma";
import { mensajeDeError } from "@/lib/mensaje-error";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";

/** Lo quita de la lista para llamar, por ejemplo si el paciente ya no va a volver. En la consulta sigue escrito. */
export async function quitarControl(id: string): Promise<{ success: true } | { success: false; error: string }> {
  try {
    await requirePermission("editar_pacientes", "crear_pacientes");
    const control = await prisma.control.findFirst({ where: await tenantWhere<Prisma.ControlWhereInput>({ id: String(id) }), select: { id: true, pacienteId: true, cerradoAt: true } });
    if (!control) return { success: false, error: "El control ya no existe." };
    if (!control.cerradoAt) await prisma.control.update({ where: { id: control.id }, data: { cerradoAt: new Date() } });
    revalidatePath("/controles");
    revalidatePath(`/pacientes/${control.pacienteId}/perfil`);
    return { success: true };
  } catch (error) {
    console.error("Error al quitar el control:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo quitar el control. Intenta de nuevo.") };
  }
}
