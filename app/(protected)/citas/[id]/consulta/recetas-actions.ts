"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createAuditLog } from "@/lib/audit-log";
import { requirePermission } from "@/lib/authz";
import type { Prisma } from "@/lib/generated/prisma";
import { mensajeDeError } from "@/lib/mensaje-error";
import { prisma } from "@/lib/prisma";
import { recetaSchema, type NuevaReceta, type RecetaGuardada } from "@/lib/recetas";
import { esMedicoActivo, getRecetas } from "@/lib/recetas-datos";
import { tenantWhere } from "@/lib/tenant-query";
import { getTenantContext } from "@/lib/tenant";
import { getZonaClinica } from "@/lib/zona-clinica";

type Resultado<T = object> = ({ success: true } & T) | { success: false; error: string };

const SOLO_MEDICOS = "Solo un médico puede hacer o anular recetas. Entra con el usuario del médico.";

/** La receta sale siempre a nombre del médico de la cita. Quién la escribió queda en la bitácora. */
export async function crearReceta(entrada: NuevaReceta): Promise<Resultado<{ receta: RecetaGuardada }>> {
  try {
    await requirePermission("editar_citas", "crear_citas");
    if (!(await esMedicoActivo())) return { success: false, error: SOLO_MEDICOS };
    const datos = recetaSchema.parse(entrada);
    const { tenantId } = await getTenantContext();
    const cita = await prisma.cita.findFirst({
      where: await tenantWhere<Prisma.CitaWhereInput>({ id: datos.citaId }),
      select: { id: true, pacienteId: true, medicoId: true, estado: true },
    });
    if (!cita) return { success: false, error: "La cita ya no existe." };
    if (cita.estado === "cancelada") return { success: false, error: "La cita está cancelada: no se puede hacer una receta." };

    const id = randomUUID();
    await prisma.receta.create({
      data: { id, tenantId, pacienteId: cita.pacienteId, medicoId: cita.medicoId, citaId: cita.id, medicamentos: datos.medicamentos, indicaciones: datos.indicaciones || null },
    });
    await createAuditLog({
      accion: "CREAR",
      entidad: "Receta",
      entidadId: id,
      resumen: `Receta creada: ${id}`,
      detalle: `Receta con ${datos.medicamentos.length === 1 ? "1 medicamento" : `${datos.medicamentos.length} medicamentos`}.`,
      valoresDespues: datos,
      metadata: { citaId: cita.id, pacienteId: cita.pacienteId, medicoId: cita.medicoId },
    });
    revalidatePath(`/pacientes/${cita.pacienteId}/perfil`);

    const receta = (await getRecetas(cita.pacienteId, await getZonaClinica())).find((fila) => fila.id === id);
    if (!receta) throw new Error("La receta no se encontró después de guardarla");
    return { success: true, receta };
  } catch (error) {
    console.error("Error al crear la receta:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo guardar la receta. Intenta de nuevo.") };
  }
}

export async function anularReceta(id: string): Promise<Resultado> {
  try {
    await requirePermission("editar_citas", "crear_citas");
    if (!(await esMedicoActivo())) return { success: false, error: SOLO_MEDICOS };
    const receta = await prisma.receta.findFirst({ where: await tenantWhere<Prisma.RecetaWhereInput>({ id }), select: { id: true, pacienteId: true, anulada: true } });
    if (!receta) return { success: false, error: "La receta ya no existe." };
    if (!receta.anulada) {
      await prisma.receta.update({ where: { id: receta.id }, data: { anulada: true } });
      await createAuditLog({ accion: "MODIFICAR", entidad: "Receta", entidadId: receta.id, resumen: `Receta anulada: ${receta.id}`, valoresAntes: { anulada: false }, valoresDespues: { anulada: true } });
    }
    revalidatePath(`/pacientes/${receta.pacienteId}/perfil`);
    return { success: true };
  } catch (error) {
    console.error("Error al anular la receta:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo anular la receta. Intenta de nuevo.") };
  }
}
