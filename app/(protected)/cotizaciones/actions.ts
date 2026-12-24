"use server";

import { requirePermission } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { Cotizacion, CotizacionSchema, CotizacionServicio } from "./schema";
import { Prisma } from "@/lib/generated/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import { mensajeDeError } from "@/lib/mensaje-error";
import { getTenantContext } from "@/lib/tenant";
import { EmailService } from "@/lib/sendEmail";
import { correoCotizacion } from "@/lib/templates/clinica";
import { diaEnZona, textoDia } from "@/lib/fecha-clinica";
import { getMarcaClinica } from "@/lib/tenant-branding";
import { formatWhatsappDate, sendTenantWhatsappTextMessage } from "@/lib/tenant-whatsapp";
import { formatMoneyAmount } from "@/lib/currency-format";
import { getTenantCurrency } from "@/lib/tenant-currency";

/**
 * Obtiene todas las cotizaciones
 */
export async function getCotizaciones(): Promise<Cotizacion[]> {
  await requirePermission("ver_cotizaciones");
  try {
    const records = await prisma.cotizacion.findMany({
      where: await tenantWhere<Prisma.CotizacionWhereInput>(),
      include: {
        paciente: true,
        detalles: {
          include: {
            servicio: true,
          },
        },
      },
      orderBy: { fecha: "desc" },
    });

    return records.map((r) => ({
      id: r.id,
      pacienteId: r.pacienteId,
      pacienteNombre: `${r.paciente.nombre} ${r.paciente.apellido}`,
      fecha: r.fecha,
      estado: r.estado,
      total: Number(r.total),
      observacion: r.observacion,
      detalles: r.detalles.map((d) => ({
        id: d.id,
        cotizacionId: d.cotizacionId,
        servicioId: d.servicioId,
        servicioNombre: d.servicio.nombre,
        precioUnitario: Number(d.precioUnitario),
        cantidad: d.cantidad,
        observacion: d.observacion,
      })),
    }));
  } catch (error) {
    console.error("Error al obtener cotizaciones:", error);
    return [];
  }
}

/**
 * Obtiene las cotizaciones de un paciente
 */
export async function getCotizacionesByPaciente(
  pacienteId: string
): Promise<Cotizacion[]> {
  await requirePermission("ver_cotizaciones", "ver_pacientes");
  try {
    const records = await prisma.cotizacion.findMany({
      where: await tenantWhere<Prisma.CotizacionWhereInput>({ pacienteId }),
      include: {
        paciente: true,
        detalles: {
          include: {
            servicio: true,
          },
        },
      },
      orderBy: { fecha: "desc" },
    });

    return records.map((r) => ({
      id: r.id,
      pacienteId: r.pacienteId,
      pacienteNombre: `${r.paciente.nombre} ${r.paciente.apellido}`,
      fecha: r.fecha,
      estado: r.estado,
      total: Number(r.total),
      observacion: r.observacion,
      detalles: r.detalles.map((d) => ({
        id: d.id,
        cotizacionId: d.cotizacionId,
        servicioId: d.servicioId,
        servicioNombre: d.servicio.nombre,
        precioUnitario: Number(d.precioUnitario),
        cantidad: d.cantidad,
        observacion: d.observacion,
      })),
    }));
  } catch (error) {
    console.error("Error al obtener cotizaciones del paciente:", error);
    return [];
  }
}

/**
 * Obtiene una cotización por ID
 */
export async function getCotizacionById(
  id: string
): Promise<Cotizacion | null> {
  await requirePermission("ver_cotizaciones", "editar_cotizaciones");
  try {
    const r = await prisma.cotizacion.findFirst({
      where: await tenantWhere<Prisma.CotizacionWhereInput>({ id }),
      include: {
        paciente: true,
        detalles: {
          include: {
            servicio: true,
          },
        },
      },
    });

    if (!r) return null;

    return {
      id: r.id,
      pacienteId: r.pacienteId,
      pacienteNombre: `${r.paciente.nombre} ${r.paciente.apellido}`,
      fecha: r.fecha,
      estado: r.estado,
      total: Number(r.total),
      observacion: r.observacion,
      detalles: r.detalles.map((d) => ({
        id: d.id,
        cotizacionId: d.cotizacionId,
        servicioId: d.servicioId,
        servicioNombre: d.servicio.nombre,
        precioUnitario: Number(d.precioUnitario),
        cantidad: d.cantidad,
        observacion: d.observacion,
      })),
    };
  } catch (error) {
    console.error(`Error al obtener cotización con ID ${id}:`, error);
    return null;
  }
}

/**
 * Crea una nueva cotización con sus detalles. Si el correo falla, la cotización ya está guardada: se avisa,
 * pero no se devuelve error, para que nadie la cree otra vez.
 */
export async function createCotizacion(
  data: Cotizacion,
  options?: { sendEmailToPaciente?: boolean }
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
    await requirePermission("crear_cotizaciones");
    const datos = CotizacionSchema.parse(data);
    const detalles = datos.detalles ?? [];
    const { tenantId } = await getTenantContext();
    const id = randomUUID();

    await prisma.$transaction(async (tx) => {
      await validarCotizacion(tx, datos.pacienteId, detalles);
      await tx.cotizacion.create({
        data: {
          id,
          tenantId,
          pacienteId: datos.pacienteId,
          fecha: datos.fecha,
          estado: datos.estado,
          total: sumarDetalles(detalles),
          observacion: datos.observacion,
          detalles: { create: filasDeDetalle(detalles, tenantId) },
        },
      });
    });

    revalidatePath("/cotizaciones");
    revalidatePath(`/pacientes/${datos.pacienteId}/perfil`);

    if (options?.sendEmailToPaciente && !(await enviarCorreoCotizacion(id)).success) {
      return { success: true, warning: "La cotización se guardó, pero el correo no se envió. Puedes reenviarlo desde la lista de cotizaciones." };
    }
    return { success: true };
  } catch (error) {
    console.error("Error al crear cotización:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo crear la cotización. Intenta de nuevo.") };
  }
}

const sumarDetalles = (detalles: CotizacionServicio[]) => detalles.reduce((total, d) => total + d.precioUnitario * d.cantidad, 0);

const filasDeDetalle = (detalles: CotizacionServicio[], tenantId: string) =>
  detalles.map((d) => ({
    id: randomUUID(),
    tenantId,
    servicioId: d.servicioId,
    precioUnitario: d.precioUnitario,
    cantidad: d.cantidad,
    observacion: d.observacion,
  }));

/** El paciente y los servicios deben ser de la clínica, y un servicio va una sola vez por cotización. */
async function validarCotizacion(tx: Prisma.TransactionClient, pacienteId: string | undefined, detalles: CotizacionServicio[]) {
  const servicioIds = [...new Set(detalles.map((d) => d.servicioId))];
  if (servicioIds.length < detalles.length) throw new Error("Hay un servicio repetido. Déjalo una sola vez y sube la cantidad.");

  if (pacienteId && !(await tx.paciente.count({ where: await tenantWhere<Prisma.PacienteWhereInput>({ id: pacienteId }) }))) {
    throw new Error("El paciente no existe en esta clínica.");
  }
  if ((await tx.servicio.count({ where: await tenantWhere<Prisma.ServicioWhereInput>({ id: { in: servicioIds } }) })) < servicioIds.length) {
    throw new Error("Uno de los servicios no existe en esta clínica.");
  }
}

/**
 * Actualiza una cotización existente. Los servicios se cambian junto con el resto: si algo falla, queda como estaba.
 */
export async function updateCotizacion(
  id: string,
  data: Partial<Cotizacion>
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    await requirePermission("editar_cotizaciones");
    const datos = CotizacionSchema.partial().parse(data);
    const { tenantId } = await getTenantContext();

    const pacienteIds = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Cotizacion WHERE id = ${id} AND tenantId = ${tenantId} FOR UPDATE`;
      const anterior = await tx.cotizacion.findFirst({ where: { id, tenantId }, select: { pacienteId: true } });
      if (!anterior) throw new Error("La cotización ya no existe.");
      await validarCotizacion(tx, datos.pacienteId, datos.detalles ?? []);

      if (datos.detalles) await tx.cotizacionServicio.deleteMany({ where: { cotizacionId: id, tenantId } });
      const cotizacion = await tx.cotizacion.update({
        where: { id },
        data: {
          pacienteId: datos.pacienteId,
          fecha: datos.fecha,
          estado: datos.estado,
          observacion: datos.observacion,
          ...(datos.detalles
            ? { total: sumarDetalles(datos.detalles), detalles: { create: filasDeDetalle(datos.detalles, tenantId) } }
            : {}),
        },
        select: { pacienteId: true },
      });
      return new Set([anterior.pacienteId, cotizacion.pacienteId]);
    });

    revalidatePath("/cotizaciones");
    revalidatePath(`/cotizaciones/${id}/edit`);
    for (const pacienteId of pacienteIds) revalidatePath(`/pacientes/${pacienteId}/perfil`);

    return { success: true };
  } catch (error) {
    console.error(`Error al actualizar cotización con ID ${id}:`, error);
    return { success: false, error: mensajeDeError(error, "No se pudo guardar la cotización. No se cambió nada; intenta de nuevo.") };
  }
}

/**
 * Elimina una cotización
 */
export async function deleteCotizacion(
  id: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("editar_cotizaciones");
    if (!id) {
      return { success: false, error: "ID de la cotización es requerido" };
    }

    await prisma.cotizacion.deleteMany({
      where: await tenantWhere<Prisma.CotizacionWhereInput>({ id }),
    });

    revalidatePath("/cotizaciones");

    return { success: true };
  } catch (error) {
    console.error(`Error al eliminar cotización con ID ${id}:`, error);
    if (error instanceof Error) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Error desconocido al eliminar cotización",
    };
  }
}

/**
 * Actualiza el estado de una cotización
 */
export async function updateEstadoCotizacion(
  id: string,
  estado: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("editar_cotizaciones");
    const existing = await prisma.cotizacion.findFirst({ where: await tenantWhere<Prisma.CotizacionWhereInput>({ id }) });
    if (!existing) return { success: false, error: "Cotización no encontrada en la clínica" };

    await prisma.cotizacion.update({
      where: { id: existing.id },
      data: { estado },
    });

    revalidatePath("/cotizaciones");
    revalidatePath(`/cotizaciones/${id}/edit`);

    return { success: true };
  } catch (error) {
    console.error(`Error al actualizar estado de cotización ${id}:`, error);
    if (error instanceof Error) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Error desconocido" };
  }
}

/**
 * Envía una cotización por correo desde la tabla de acciones
 */
export async function sendCotizacionEmail(
  id: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
    await requirePermission("ver_cotizaciones");
    return await enviarCorreoCotizacion(id);
  } catch (error) {
    return { success: false, error: mensajeDeError(error, "No se pudo enviar el correo.") };
  }
}

async function enviarCorreoCotizacion(id: string): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const cotizacion = await prisma.cotizacion.findFirst({
      where: await tenantWhere<Prisma.CotizacionWhereInput>({ id }),
      include: {
        paciente: { select: { nombre: true, apellido: true, correo: true } },
        detalles: { include: { servicio: { select: { nombre: true } } } },
      },
    });

    if (!cotizacion) return { success: false, error: "Cotización no encontrada en la clínica" };
    if (!cotizacion.paciente?.correo) {
      return { success: false, error: "El paciente no tiene correo registrado para enviar la cotización." };
    }

    const { marca, envio, zona } = await getMarcaClinica((await getTenantContext()).tenantId);
    const currency = await getTenantCurrency(cotizacion.tenantId);

    await new EmailService().sendMail({
      ...envio,
      to: cotizacion.paciente.correo,
      subject: `Tu cotización de ${marca.nombre}`,
      maxIntentos: 2,
      ...correoCotizacion({
        marca,
        paciente: `${cotizacion.paciente.nombre} ${cotizacion.paciente.apellido}`,
        fecha: textoDia(diaEnZona(cotizacion.fecha, zona), "d 'de' MMMM"),
        servicios: cotizacion.detalles.map(({ servicio, cantidad, precioUnitario }) => ({
          nombre: servicio.nombre,
          cantidad,
          importe: formatMoneyAmount(Number(precioUnitario) * cantidad, currency),
        })),
        total: formatMoneyAmount(Number(cotizacion.total), currency),
        observacion: cotizacion.observacion,
      }),
    });

    return { success: true };
  } catch (error) {
    console.error(`Error al enviar cotización por email ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}


/**
 * Envía una cotización por WhatsApp desde la tabla de acciones
 */
export async function sendCotizacionWhatsapp(
  id: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("ver_cotizaciones");
    if (!id) return { success: false, error: "ID de la cotización es requerido" };

    const cotizacion = await prisma.cotizacion.findFirst({
      where: await tenantWhere<Prisma.CotizacionWhereInput>({ id }),
      include: {
        paciente: { select: { nombre: true, apellido: true, telefono: true } },
        detalles: { include: { servicio: { select: { nombre: true } } } },
      },
    });

    if (!cotizacion) return { success: false, error: "Cotización no encontrada en la clínica" };
    if (!cotizacion.paciente?.telefono) {
      return { success: false, error: "El paciente no tiene teléfono registrado para WhatsApp." };
    }

    const servicios = cotizacion.detalles
      .slice(0, 8)
      .map((detalle) => `• ${detalle.servicio.nombre} x${detalle.cantidad}`);
    const serviciosResumen = [
      ...servicios,
      cotizacion.detalles.length > 8 ? `• Y ${cotizacion.detalles.length - 8} servicio(s) adicional(es)` : null,
    ].filter(Boolean);

    const currency = await getTenantCurrency(cotizacion.tenantId);

    return sendTenantWhatsappTextMessage({
      to: cotizacion.paciente.telefono,
      recipientName: `${cotizacion.paciente.nombre} ${cotizacion.paciente.apellido}`,
      body: [
        "Te compartimos tu cotización:",
        `Fecha: ${formatWhatsappDate(new Date(cotizacion.fecha))}`,
        `Estado: ${cotizacion.estado}`,
        `Total: ${formatMoneyAmount(Number(cotizacion.total), currency)}`,
        serviciosResumen.length ? "Servicios:" : null,
        ...serviciosResumen,
        cotizacion.observacion ? `Observación: ${cotizacion.observacion}` : null,
      ].filter(Boolean).join("\n"),
    });
  } catch (error) {
    console.error(`Error al enviar cotización por WhatsApp ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}

/**
 * Obtiene los servicios activos para el select
 */
export async function getServiciosActivos(): Promise<
  { id: string; nombre: string; precioBase: number }[]
> {
  try {
    const servicios = await prisma.servicio.findMany({
      where: await tenantWhere<Prisma.ServicioWhereInput>({ activo: true }),
      select: {
        id: true,
        nombre: true,
        precioBase: true,
      },
      orderBy: { nombre: "asc" },
    });

    return servicios.map((s) => ({
      id: s.id,
      nombre: s.nombre,
      precioBase: Number(s.precioBase),
    }));
  } catch (error) {
    console.error("Error al obtener servicios activos:", error);
    return [];
  }
}
