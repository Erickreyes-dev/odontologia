"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import { claveExamen, examenClinicaSchema, LISTA_BASE, ordenExamenSchema, type Examen, type NuevaOrdenExamen, type OrdenExamenGuardada } from "@/lib/examenes";
import { getOrdenesExamen } from "@/lib/examenes-datos";
import type { Prisma } from "@/lib/generated/prisma";
import { mensajeDeError } from "@/lib/mensaje-error";
import { prisma } from "@/lib/prisma";
import { esMedicoActivo } from "@/lib/recetas-datos";
import { esArchivoDeClinica } from "@/lib/s3";
import { tenantWhere } from "@/lib/tenant-query";
import { getTenantContext } from "@/lib/tenant";
import { getZonaClinica } from "@/lib/zona-clinica";

type Fallo = { success: false; error: string };
type ResultadoOrden = { success: true; orden: OrdenExamenGuardada } | Fallo;

const SOLO_MEDICOS = "Solo un médico puede hacer o anular órdenes. Entra con el usuario del médico.";
const NO_EXISTE = "La orden ya no existe.";

const buscarOrden = async (id: string) =>
  prisma.ordenExamen.findFirst({ where: await tenantWhere<Prisma.OrdenExamenWhereInput>({ id: String(id) }), select: { id: true, pacienteId: true, anulada: true, resultadosAt: true, _count: { select: { archivos: true } } } });

/** La orden como quedó guardada, para mostrarla sin volver a cargar la página. */
async function responder(id: string, pacienteId: string): Promise<ResultadoOrden> {
  revalidatePath(`/pacientes/${pacienteId}/perfil`);
  revalidatePath("/examenes");
  const [orden] = await getOrdenesExamen({ id }, await getZonaClinica());
  if (!orden) throw new Error(NO_EXISTE);
  return { success: true, orden };
}

function fallar(error: unknown, general: string): Fallo {
  console.error(general, error);
  return { success: false, error: mensajeDeError(error, general) };
}

/** La orden sale siempre a nombre del médico de la cita. Quién la hizo queda en la bitácora. */
export async function crearOrdenExamen(entrada: NuevaOrdenExamen): Promise<ResultadoOrden> {
  try {
    await requirePermission("editar_citas", "crear_citas");
    if (!(await esMedicoActivo())) return { success: false, error: SOLO_MEDICOS };
    const datos = ordenExamenSchema.parse(entrada);
    const examenes = [...new Map(datos.examenes.map((examen) => [claveExamen(examen), examen])).values()];
    const { tenantId } = await getTenantContext();
    const cita = await prisma.cita.findFirst({
      where: await tenantWhere<Prisma.CitaWhereInput>({ id: datos.citaId }),
      select: { id: true, pacienteId: true, medicoId: true, estado: true },
    });
    if (!cita) return { success: false, error: "La cita ya no existe." };
    if (cita.estado === "cancelada") return { success: false, error: "La cita está cancelada: no se puede hacer una orden." };

    const id = randomUUID();
    await prisma.ordenExamen.create({
      data: { id, tenantId, pacienteId: cita.pacienteId, medicoId: cita.medicoId, citaId: cita.id, examenes, motivo: datos.motivo || null, indicaciones: datos.indicaciones || null },
    });
    return await responder(id, cita.pacienteId);
  } catch (error) {
    return fallar(error, "No se pudo guardar la orden. Intenta de nuevo.");
  }
}

export async function anularOrdenExamen(id: string): Promise<ResultadoOrden> {
  try {
    await requirePermission("editar_citas", "crear_citas");
    if (!(await esMedicoActivo())) return { success: false, error: SOLO_MEDICOS };
    const orden = await buscarOrden(id);
    if (!orden) return { success: false, error: NO_EXISTE };
    if (orden.resultadosAt || orden._count.archivos > 0) return { success: false, error: "La orden ya tiene resultados: no se puede anular." };
    if (!orden.anulada) await prisma.ordenExamen.update({ where: { id: orden.id }, data: { anulada: true } });
    return await responder(orden.id, orden.pacienteId);
  } catch (error) {
    return fallar(error, "No se pudo anular la orden. Intenta de nuevo.");
  }
}

/** Guarda un resultado ya subido a la carpeta de pacientes. También sale en los archivos del paciente. */
export async function agregarResultado(input: { ordenId: string; nombre: string; key: string; mimeType?: string; size?: number }): Promise<ResultadoOrden> {
  try {
    const session = await requirePermission("editar_pacientes", "crear_pacientes");
    const { tenantId } = await getTenantContext();
    if (!esArchivoDeClinica(input.key, { id: tenantId, slug: session.TenantSlug }, ["pacientes"])) return { success: false, error: "Archivo no válido." };
    const orden = await buscarOrden(input.ordenId);
    if (!orden) return { success: false, error: NO_EXISTE };
    if (orden.anulada) return { success: false, error: "La orden está anulada." };
    await prisma.$transaction([
      prisma.pacienteArchivo.create({
        data: { id: randomUUID(), tenantId, pacienteId: orden.pacienteId, ordenExamenId: orden.id, nombre: String(input.nombre).slice(0, 255), key: input.key, mimeType: input.mimeType?.slice(0, 120) || null, size: input.size ?? null },
      }),
      prisma.ordenExamen.update({ where: { id: orden.id }, data: { resultadosAt: orden.resultadosAt ?? new Date() } }),
    ]);
    return await responder(orden.id, orden.pacienteId);
  } catch (error) {
    return fallar(error, "No se pudo guardar el resultado. Intenta de nuevo.");
  }
}

/** Para los resultados en papel, y para corregir una orden marcada por error. */
export async function marcarResultados(id: string, recibidos: boolean): Promise<ResultadoOrden> {
  try {
    await requirePermission("editar_pacientes", "crear_pacientes");
    const orden = await buscarOrden(id);
    if (!orden) return { success: false, error: NO_EXISTE };
    if (orden.anulada) return { success: false, error: "La orden está anulada." };
    if (!recibidos && orden._count.archivos > 0) return { success: false, error: "La orden tiene archivos de resultados. Elimínalos primero en el perfil del paciente." };
    if (Boolean(orden.resultadosAt) !== (recibidos === true)) {
      await prisma.ordenExamen.update({ where: { id: orden.id }, data: { resultadosAt: recibidos === true ? new Date() : null } });
    }
    return await responder(orden.id, orden.pacienteId);
  } catch (error) {
    return fallar(error, "No se pudo guardar el cambio. Intenta de nuevo.");
  }
}

const esDeLaLista = (examen: Examen) => LISTA_BASE.some((base) => claveExamen(base) === claveExamen(examen));

/** Muestra u oculta un examen de la lista de esta clínica. Los que agregó la clínica se crean al mostrarlos y se borran al ocultarlos. */
export async function cambiarExamen(entrada: Examen, visible: boolean): Promise<{ success: true } | Fallo> {
  try {
    await requirePermission("crear_pacientes");
    const examen = examenClinicaSchema.parse(entrada);
    const { tenantId } = await getTenantContext();
    const suyo = { tenantId, grupo: examen.grupo, nombre: examen.nombre };
    if (esDeLaLista(examen) === visible) {
      await prisma.examenClinica.deleteMany({ where: suyo });
    } else {
      await prisma.examenClinica.upsert({ where: { tenantId_grupo_nombre: suyo }, create: { ...suyo, oculto: !visible }, update: { oculto: !visible } });
    }
    revalidatePath("/mantenimiento/examenes");
    return { success: true };
  } catch (error) {
    return fallar(error, "No se pudo guardar el cambio. Intenta de nuevo.");
  }
}
