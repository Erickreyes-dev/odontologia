"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { requirePermission } from "@/lib/authz";
import { conMayuscula, esDia, hora12, instante, textoDia } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { getZonaClinica } from "@/lib/zona-clinica";
import { sendCitaEmail } from "./actions";
import { getCitasExcel, getDoctoresAgenda } from "./agenda-datos";
import type { DatosFormulario, FiltrosLista } from "./agenda-tipos";
import { buscarChoque } from "./horario";

type Resultado<T = object> = ({ success: true } & T) | { success: false; error: string };

/** Error cuyo texto se puede mostrar a la persona. */
class AvisoError extends Error {}

const opcional = (max: number, mensaje: string) =>
  z.string().trim().max(max, mensaje).transform((valor) => valor || null);

const AgendarSchema = z.object({
  paciente: z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("registrado"), id: z.string().min(1, "Elige al paciente") }),
    z.object({
      tipo: z.literal("nuevo"),
      nombre: z.string().trim().min(1, "Escribe el nombre del paciente").max(100),
      apellido: z.string().trim().min(1, "Escribe el apellido del paciente").max(100),
      identidad: z.string().trim().min(1, "Escribe la identidad del paciente").max(50),
      telefono: opcional(20, "El teléfono es muy largo"),
      correo: opcional(150, "El correo es muy largo").refine((valor) => !valor || z.string().email().safeParse(valor).success, "Revisa el correo del paciente"),
    }),
  ]),
  medicoId: z.string().min(1, "Elige quién atiende"),
  consultorioId: z.string().min(1, "Elige el consultorio"),
  dia: z.string().refine(esDia, "Elige la fecha"),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Elige la hora"),
  motivo: opcional(255, "El motivo es muy largo"),
  observacion: opcional(255, "La observación es muy larga"),
  solicitudId: z.string().optional(),
  seguimientoId: z.string().optional(),
  enviarCorreo: z.boolean(),
});

export type AgendarInput = z.input<typeof AgendarSchema>;

const mensajeDe = (error: unknown, respaldo: string) => {
  if (error instanceof z.ZodError) return error.errors[0]?.message ?? respaldo;
  if (error instanceof AvisoError || (error instanceof Error && error.name === "PermissionError")) return error.message;
  return respaldo;
};

/**
 * Crea una cita y, si hace falta, registra antes al paciente. Si viene de una solicitud de la página web, la marca
 * como respondida. Todo se guarda junto: si algo falla, no queda un paciente ni una cita a medias.
 */
export async function agendarCita(input: AgendarInput): Promise<Resultado<{ id: string; dia: string; aviso?: string }>> {
  try {
    await requirePermission("crear_citas");
    const datos = AgendarSchema.parse(input);
    if (datos.paciente.tipo === "nuevo") await requirePermission("crear_pacientes");

    const fechaHora = instante(datos.dia, datos.hora, await getZonaClinica());
    const choque = await buscarChoque({
      fechaHora,
      medicoId: datos.medicoId,
      consultorioId: datos.consultorioId,
      pacienteId: datos.paciente.tipo === "registrado" ? datos.paciente.id : undefined,
    });
    if (choque) return { success: false, error: choque };

    const [medico, consultorio] = await Promise.all([
      prisma.medico.findFirst({ where: await tenantWhere<Prisma.MedicoWhereInput>({ idEmpleado: datos.medicoId }), select: { idEmpleado: true } }),
      prisma.consultorio.findFirst({ where: await tenantWhere<Prisma.ConsultorioWhereInput>({ id: datos.consultorioId }), select: { id: true } }),
    ]);
    if (!medico) return { success: false, error: "No se encontró a quien atiende. Elige otra vez." };
    if (!consultorio) return { success: false, error: "No se encontró el consultorio. Elige otra vez." };

    const id = randomUUID();
    await prisma.$transaction(async (tx) => {
      let pacienteId: string;
      if (datos.paciente.tipo === "nuevo") {
        const { nombre, apellido, identidad, telefono, correo } = datos.paciente;
        const existente = await tx.paciente.findFirst({
          where: await tenantWhere<Prisma.PacienteWhereInput>({ identidad }),
          select: { nombre: true, apellido: true },
        });
        if (existente) {
          throw new AvisoError(`Esa identidad ya es de ${existente.nombre} ${existente.apellido}. Búscalo en "Ya registrado".`);
        }
        pacienteId = randomUUID();
        await tx.paciente.create({
          data: await withTenantData({ id: pacienteId, nombre, apellido, identidad, telefono, correo, activo: true }),
        });
      } else {
        const paciente = await tx.paciente.findFirst({
          where: await tenantWhere<Prisma.PacienteWhereInput>({ id: datos.paciente.id }),
          select: { id: true },
        });
        if (!paciente) throw new AvisoError("No se encontró al paciente. Elígelo otra vez.");
        pacienteId = paciente.id;
      }

      await tx.cita.create({
        data: await withTenantData({
          id,
          pacienteId,
          medicoId: datos.medicoId,
          consultorioId: datos.consultorioId,
          fechaHora,
          estado: "programada",
          motivo: datos.motivo,
          observacion: datos.observacion,
        }),
      });

      // Une la cita con la etapa del plan, para que la consulta la cargue sola. Si se eligió a otro paciente, no aplica.
      if (datos.seguimientoId) {
        await tx.seguimiento.updateMany({
          where: await tenantWhere<Prisma.SeguimientoWhereInput>({ id: datos.seguimientoId, pacienteId, estado: "PENDIENTE" }),
          data: { citaId: id },
        });
      }

      if (datos.solicitudId) {
        const { count } = await tx.solicitudCitaPublica.updateMany({
          where: await tenantWhere<Prisma.SolicitudCitaPublicaWhereInput>({ id: datos.solicitudId, atendidaAt: null }),
          data: { atendidaAt: new Date(), citaId: id },
        });
        if (count === 0) throw new AvisoError("Alguien más ya respondió esta solicitud. Actualiza la página para verla.");
      }
    });

    // La cita ya quedó guardada: un correo que falla se avisa, pero no se cuenta como error.
    let aviso: string | undefined;
    if (datos.enviarCorreo) {
      const correo = await sendCitaEmail(id);
      if (!correo.success) aviso = `La cita se guardó, pero el correo no salió: ${correo.error}`;
    }

    revalidatePath("/citas");
    if (datos.seguimientoId) revalidatePath("/planes-tratamiento", "layout");
    if (datos.paciente.tipo === "nuevo") revalidatePath("/pacientes");
    return { success: true, id, dia: datos.dia, aviso };
  } catch (error) {
    console.error("Error al agendar la cita:", error);
    return { success: false, error: mensajeDe(error, "No se pudo guardar la cita. Intenta de nuevo.") };
  }
}

/** Quita de la lista una solicitud que se resolvió por otro medio, o que no se va a agendar. */
export async function marcarSolicitudRespondida(id: string, respondida: boolean): Promise<Resultado> {
  try {
    await requirePermission("crear_citas", "editar_citas");
    await prisma.solicitudCitaPublica.updateMany({
      where: await tenantWhere<Prisma.SolicitudCitaPublicaWhereInput>({ id, citaId: null }),
      data: { atendidaAt: respondida ? new Date() : null },
    });
    revalidatePath("/citas");
    return { success: true };
  } catch (error) {
    console.error("Error al marcar la solicitud:", error);
    return { success: false, error: mensajeDe(error, "No se pudo actualizar la solicitud.") };
  }
}

export async function getDatosFormulario(): Promise<DatosFormulario> {
  await requirePermission("crear_citas", "editar_citas");
  const [pacientes, medicos, consultorios] = await Promise.all([
    prisma.paciente.findMany({
      where: await tenantWhere<Prisma.PacienteWhereInput>({ activo: true }),
      select: { id: true, nombre: true, apellido: true, identidad: true, telefono: true, correo: true },
      orderBy: [{ nombre: "asc" }, { apellido: "asc" }],
    }),
    getDoctoresAgenda(),
    prisma.consultorio.findMany({
      where: await tenantWhere<Prisma.ConsultorioWhereInput>({ activo: true }),
      select: { id: true, nombre: true },
      orderBy: { nombre: "asc" },
    }),
  ]);
  return {
    pacientes: pacientes.map(({ apellido, ...paciente }) => ({ ...paciente, nombre: `${paciente.nombre} ${apellido}` })),
    medicos,
    consultorios,
  };
}

/** Todas las citas que cumplen los filtros de la lista, no solo la página que se ve. */
export async function getFilasExcel(filtros: Omit<FiltrosLista, "pagina">) {
  await requirePermission("ver_citas");
  if (!esDia(filtros.desde) || !esDia(filtros.hasta)) return [];
  const citas = await getCitasExcel(filtros, await getZonaClinica());
  return citas.map((cita) => ({
    Fecha: textoDia(cita.dia, "dd/MM/yyyy"),
    Hora: hora12(cita.hora),
    Paciente: cita.paciente,
    Identidad: cita.identidad,
    Teléfono: cita.telefono ?? "",
    Doctor: cita.medico,
    Consultorio: cita.consultorio,
    Motivo: cita.motivo ?? "",
    Observaciones: cita.observacion ?? "",
    Estado: conMayuscula(cita.estado),
  }));
}
