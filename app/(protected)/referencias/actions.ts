"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import type { Prisma } from "@/lib/generated/prisma";
import { mensajeDeError } from "@/lib/mensaje-error";
import { prisma } from "@/lib/prisma";
import { esMedicoActivo } from "@/lib/recetas-datos";
import { referenciaSchema, type NuevaReferencia, type ReferenciaGuardada } from "@/lib/referencias";
import { getReferencias } from "@/lib/referencias-datos";
import { tenantWhere } from "@/lib/tenant-query";
import { getTenantContext } from "@/lib/tenant";
import { getZonaClinica } from "@/lib/zona-clinica";

type Resultado = { success: true; referencia: ReferenciaGuardada } | { success: false; error: string };

const SOLO_MEDICOS = "Solo un médico puede hacer o anular referencias. Entra con el usuario del médico.";

async function responder(id: string, pacienteId: string): Promise<Resultado> {
  revalidatePath(`/pacientes/${pacienteId}/perfil`);
  const [referencia] = await getReferencias({ id }, await getZonaClinica());
  return referencia ? { success: true, referencia } : { success: false, error: "La referencia ya no existe." };
}

/** Sale siempre a nombre del médico de la cita. Quién la hizo queda en la bitácora. */
export async function crearReferencia(entrada: NuevaReferencia): Promise<Resultado> {
  try {
    await requirePermission("editar_citas", "crear_citas");
    if (!(await esMedicoActivo())) return { success: false, error: SOLO_MEDICOS };
    const { citaId, especialidad, dirigidaA, motivo, resumen, urgente } = referenciaSchema.parse(entrada);
    const { tenantId } = await getTenantContext();
    const cita = await prisma.cita.findFirst({ where: await tenantWhere<Prisma.CitaWhereInput>({ id: citaId }), select: { id: true, pacienteId: true, medicoId: true, estado: true } });
    if (!cita) return { success: false, error: "La cita ya no existe." };
    if (cita.estado === "cancelada") return { success: false, error: "La cita está cancelada: no se puede hacer una referencia." };
    const id = randomUUID();
    await prisma.referencia.create({
      data: { id, tenantId, pacienteId: cita.pacienteId, medicoId: cita.medicoId, citaId: cita.id, especialidad, dirigidaA: dirigidaA || null, motivo, resumen: resumen || null, urgente },
    });
    return await responder(id, cita.pacienteId);
  } catch (error) {
    console.error("Error al crear la referencia:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo guardar la referencia. Intenta de nuevo.") };
  }
}

export async function anularReferencia(id: string): Promise<Resultado> {
  try {
    await requirePermission("editar_citas", "crear_citas");
    if (!(await esMedicoActivo())) return { success: false, error: SOLO_MEDICOS };
    const referencia = await prisma.referencia.findFirst({ where: await tenantWhere<Prisma.ReferenciaWhereInput>({ id: String(id) }), select: { id: true, pacienteId: true, anulada: true } });
    if (!referencia) return { success: false, error: "La referencia ya no existe." };
    if (!referencia.anulada) await prisma.referencia.update({ where: { id: referencia.id }, data: { anulada: true } });
    return await responder(referencia.id, referencia.pacienteId);
  } catch (error) {
    console.error("Error al anular la referencia:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo anular la referencia. Intenta de nuevo.") };
  }
}
