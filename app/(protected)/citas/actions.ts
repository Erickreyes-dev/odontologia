/* eslint-disable @typescript-eslint/no-explicit-any */
"use server";

import { requirePermission } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { buscarChoque, normalizeAppointmentDate } from "./horario";
import { Cita, CitaSchema, ESTADOS_CITA } from "./schema";
import { Prisma } from "@/lib/generated/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import { EmailService } from "@/lib/sendEmail";
import { generateAppointmentEmailHtml } from "@/lib/templates/clinical-notifications";
import { getTenantEmailBranding } from "@/lib/tenant-branding";
import { buildDoctorFromAddress, resolveDoctorSenderName } from "@/lib/doctor-mailer";
import { formatWhatsappDate, sendTenantWhatsappTextMessage } from "@/lib/tenant-whatsapp";

const esEstadoCita = (estado: string) => ESTADOS_CITA.some(({ value }) => value === estado);

/**
 * Obtiene las citas de un paciente especifico
 */
export async function getCitasByPaciente(pacienteId: string): Promise<Cita[]> {
  await requirePermission("ver_citas", "ver_pacientes");
  try {
    const records = await prisma.cita.findMany({
      where: await tenantWhere<Prisma.CitaWhereInput>({ pacienteId }),
      orderBy: { fechaHora: "desc" },
      include: {
        paciente: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            identidad: true,
          },
        },
        medico: {
          select: {
            idEmpleado: true,
            empleado: {
              select: {
                nombre: true,
                apellido: true,
              },
            },
          },
        },
        consultorio: {
          select: {
            id: true,
            nombre: true,
          },
        },
      },
    });

    return records.map((r) => ({
      id: r.id,
      pacienteId: r.pacienteId,
      medicoId: r.medicoId,
      consultorioId: r.consultorioId,
      fechaHora: new Date(r.fechaHora),
      estado: r.estado,
      motivo: r.motivo,
      observacion: r.observacion,
      paciente: r.paciente,
      medico: r.medico,
      consultorio: r.consultorio,
    }));
  } catch (error) {
    console.error("Error al obtener citas del paciente:", error);
    return [];
  }
}

export async function getSeguimientoContextoParaCita(seguimientoId: string): Promise<
  | {
      id: string;
      pacienteId: string;
      motivo: string;
    }
  | null
> {
  await requirePermission("ver_citas", "crear_citas");
  try {
    const seguimiento = await prisma.seguimiento.findFirst({
      where: await tenantWhere<Prisma.SeguimientoWhereInput>({ id: seguimientoId, estado: "PENDIENTE" }),
      include: {
        etapa: {
          include: {
            plan: true,
            servicios: { include: { servicio: true } },
          },
        },
      },
    });

    if (!seguimiento) return null;

    const servicios = seguimiento.etapa.servicios
      .map((item) => item.servicio.nombre)
      .join(", ");

    return {
      id: seguimiento.id,
      pacienteId: seguimiento.pacienteId,
      motivo: `Seguimiento ${seguimiento.etapa.nombre} (${servicios || "Sin servicios"}) - Plan ${seguimiento.etapa.plan.nombre}`,
    };
  } catch (error) {
    console.error(`Error al obtener seguimiento ${seguimientoId}:`, error);
    return null;
  }
}

/**
 * Actualiza una cita existente
 */
export async function updateCita(
  id: string,
  data: Partial<Cita>
): Promise<{ success: true; data: Cita } | { success: false; error: string }> {
  try {
  await requirePermission("editar_citas");
    if (!id) {
      return { success: false, error: "ID de la cita es requerido" };
    }

    const validatedData = CitaSchema.partial().parse(data);
    const fechaHora =
      validatedData.fechaHora !== undefined
        ? normalizeAppointmentDate(new Date(validatedData.fechaHora))
        : undefined;

    const existing = await prisma.cita.findFirst({
      where: await tenantWhere<Prisma.CitaWhereInput>({ id }),
      include: { consulta: { select: { id: true } } },
    });
    if (!existing) return { success: false, error: "Cita no encontrada en la clínica" };
    if (validatedData.estado !== undefined && validatedData.estado !== existing.estado && !esEstadoCita(validatedData.estado)) {
      return { success: false, error: "Ese estado no existe para una cita" };
    }

    const { pacienteId, medicoId, consultorioId } = validatedData;
    // La consulta es del paciente que se atendió: cambiarlo pasaría su historial a otra persona.
    if (existing.consulta && pacienteId && pacienteId !== existing.pacienteId) {
      return { success: false, error: "Esta cita ya tiene una consulta guardada, así que no se puede cambiar de paciente." };
    }
    const [paciente, medico, consultorio] = await Promise.all([
      pacienteId ? prisma.paciente.count({ where: await tenantWhere<Prisma.PacienteWhereInput>({ id: pacienteId }) }) : 1,
      medicoId ? prisma.medico.count({ where: await tenantWhere<Prisma.MedicoWhereInput>({ idEmpleado: medicoId }) }) : 1,
      consultorioId ? prisma.consultorio.count({ where: await tenantWhere<Prisma.ConsultorioWhereInput>({ id: consultorioId }) }) : 1,
    ]);
    if (!paciente) return { success: false, error: "No se encontró al paciente. Elígelo otra vez." };
    if (!medico) return { success: false, error: "No se encontró a quien atiende. Elige otra vez." };
    if (!consultorio) return { success: false, error: "No se encontró el consultorio. Elige otra vez." };

    const cambiaHora = fechaHora !== undefined && fechaHora.getTime() !== normalizeAppointmentDate(existing.fechaHora).getTime();
    const seReactiva = existing.estado === "cancelada" && validatedData.estado !== undefined && validatedData.estado !== "cancelada";
    const nueva = {
      fechaHora: fechaHora ?? existing.fechaHora,
      medicoId: medicoId || existing.medicoId,
      consultorioId: consultorioId || existing.consultorioId,
      pacienteId: pacienteId || existing.pacienteId,
    };
    // Corregir solo el motivo de una cita no debe fallar porque otra ya estaba a la misma hora.
    const cambiaLugar =
      cambiaHora || nueva.medicoId !== existing.medicoId || nueva.consultorioId !== existing.consultorioId || nueva.pacienteId !== existing.pacienteId;
    if (seReactiva || (cambiaLugar && (validatedData.estado ?? existing.estado) !== "cancelada")) {
      const choque = await buscarChoque(nueva, id);
      if (choque) return { success: false, error: choque };
    }

    const r = await prisma.cita.update({
      where: { id: existing.id },
      data: {
        ...(validatedData.pacienteId && { pacienteId: validatedData.pacienteId }),
        ...(validatedData.medicoId && { medicoId: validatedData.medicoId }),
        ...(validatedData.consultorioId && { consultorioId: validatedData.consultorioId }),
        ...(fechaHora && { fechaHora }),
        // Con otra hora, el recordatorio que ya salió no sirve: se envía de nuevo.
        ...(cambiaHora && { recordatorioEnviadoAt: null }),
        ...(validatedData.estado !== undefined && { estado: validatedData.estado }),
        ...(validatedData.motivo !== undefined && { motivo: validatedData.motivo }),
        ...(validatedData.observacion !== undefined && { observacion: validatedData.observacion }),
      },
    });



    const result = {
      id: r.id,
      pacienteId: r.pacienteId,
      medicoId: r.medicoId,
      consultorioId: r.consultorioId,
      fechaHora: new Date(r.fechaHora),
      estado: r.estado,
      motivo: r.motivo,
      observacion: r.observacion,
    };

    revalidatePath("/citas");
    revalidatePath(`/citas/${id}/edit`);

    return { success: true, data: result };
  } catch (error) {
    console.error(`Error al actualizar cita con ID ${id}:`, error);
    if (error instanceof Error) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Error desconocido al actualizar cita" };
  }
}

/**
 * Elimina una cita por ID
 */
export async function deleteCita(
  id: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("editar_citas");
    if (!id) {
      return { success: false, error: "ID de la cita es requerido" };
    }

    const error = await prisma.$transaction(async (tx) => {
      const cita = await tx.cita.findFirst({
        where: await tenantWhere<Prisma.CitaWhereInput>({ id }),
        select: { id: true, consulta: { select: { id: true } } },
      });
      if (!cita) return "Cita no encontrada en la clínica";
      // Borrar la cita borraría también la consulta: diagnóstico, odontograma, servicios y productos.
      if (cita.consulta) return "Esta cita tiene una consulta guardada y no se puede eliminar, para no perder el historial del paciente.";
      await tx.solicitudCitaPublica.updateMany({ where: await tenantWhere<Prisma.SolicitudCitaPublicaWhereInput>({ citaId: id }), data: { citaId: null } });
      await tx.cita.delete({ where: { id: cita.id } });
      return null;
    });
    if (error) return { success: false, error };

    revalidatePath("/citas");

    return { success: true };
  } catch (error) {
    console.error(`Error al eliminar cita con ID ${id}:`, error);
    if (error instanceof Error) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Error desconocido al eliminar cita" };
  }
}

/**
 * Cambia el estado de una cita
 */
export async function cambiarEstadoCita(
  id: string,
  estado: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("editar_citas");
    if (!id) {
      return { success: false, error: "ID de la cita es requerido" };
    }

    if (!esEstadoCita(estado)) return { success: false, error: "Ese estado no existe para una cita" };

    const existing = await prisma.cita.findFirst({ where: await tenantWhere<Prisma.CitaWhereInput>({ id }) });
    if (!existing) return { success: false, error: "Cita no encontrada en la clínica" };

    // Mientras estuvo cancelada, otra cita pudo tomar su hora.
    if (existing.estado === "cancelada" && estado === "programada") {
      const choque = await buscarChoque(existing, existing.id);
      if (choque) return { success: false, error: choque };
    }

    await prisma.cita.update({
      where: { id: existing.id },
      data: { estado },
    });

    revalidatePath("/citas");

    return { success: true };
  } catch (error) {
    console.error(`Error al cambiar estado de cita con ID ${id}:`, error);
    if (error instanceof Error) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Error desconocido al cambiar estado" };
  }
}

/**
 * Envía una cita por correo desde la tabla de acciones
 */
export async function sendCitaEmail(
  id: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("ver_citas");
    if (!id) return { success: false, error: "ID de la cita es requerido" };

    const cita = await prisma.cita.findFirst({
      where: await tenantWhere<Prisma.CitaWhereInput>({ id }),
      include: {
        paciente: { select: { nombre: true, apellido: true, correo: true } },
        medico: { include: { empleado: { select: { nombre: true, apellido: true } } } },
        consultorio: { select: { nombre: true } },
      },
    });

    if (!cita) return { success: false, error: "Cita no encontrada en la clínica" };
    if (!cita.paciente?.correo) {
      return { success: false, error: "El paciente no tiene correo registrado para enviar la cita." };
    }

    const doctorName = `${cita.medico?.empleado?.nombre ?? ""} ${cita.medico?.empleado?.apellido ?? ""}`.trim() || await resolveDoctorSenderName();
    const { clinicLogoBase64, tenantName } = await getTenantEmailBranding();
    const emailService = new EmailService();

    await emailService.sendMail({
      to: cita.paciente.correo,
      from: buildDoctorFromAddress(doctorName),
      subject: `Confirmación de cita - Dr(a). ${doctorName}`,
      html: generateAppointmentEmailHtml({
        pacienteNombre: `${cita.paciente.nombre} ${cita.paciente.apellido}`,
        medicoNombre: doctorName,
        consultorioNombre: cita.consultorio.nombre,
        fechaHora: new Date(cita.fechaHora),
        motivo: cita.motivo,
        observacion: cita.observacion,
        clinicLogoBase64,
        tenantName,
      }),
    });

    return { success: true };
  } catch (error) {
    console.error(`Error al enviar cita por email ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}


/**
 * Envía la información de una cita por WhatsApp al número del paciente.
 */
export async function sendCitaWhatsapp(
  id: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("ver_citas");
    if (!id) return { success: false, error: "ID de la cita es requerido" };

    const cita = await prisma.cita.findFirst({
      where: await tenantWhere<Prisma.CitaWhereInput>({ id }),
      include: {
        paciente: { select: { nombre: true, apellido: true, telefono: true } },
        medico: { include: { empleado: { select: { nombre: true, apellido: true } } } },
        consultorio: { select: { nombre: true } },
      },
    });

    if (!cita) return { success: false, error: "Cita no encontrada en la clínica" };
    if (!cita.paciente?.telefono) return { success: false, error: "El paciente no tiene teléfono registrado para WhatsApp." };

    const doctorName = `${cita.medico?.empleado?.nombre ?? ""} ${cita.medico?.empleado?.apellido ?? ""}`.trim() || "Por asignar";
    const fecha = formatWhatsappDate(new Date(cita.fechaHora));

    const result = await sendTenantWhatsappTextMessage({
      to: cita.paciente.telefono,
      recipientName: `${cita.paciente.nombre} ${cita.paciente.apellido}`,
      body: [
        "Te compartimos la información de tu cita:",
        `Fecha y hora: ${fecha}`,
        `Doctor(a): ${doctorName}`,
        `Consultorio: ${cita.consultorio.nombre}`,
        cita.motivo ? `Motivo: ${cita.motivo}` : null,
        cita.observacion ? `Observación: ${cita.observacion}` : null,
      ].filter(Boolean).join("\n"),
    });

    return result;
  } catch (error) {
    console.error(`Error al enviar cita por WhatsApp ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}
