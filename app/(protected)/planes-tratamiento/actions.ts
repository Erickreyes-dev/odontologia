"use server";

import { requirePermission } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import {
  PlanTratamiento,
  PlanTratamientoSchema,
  PlanEtapa,
  Seguimiento,
} from "./schema";
import { PlanEstado, SeguimientoEstado } from "@/lib/generated/prisma";
import { Prisma } from "@/lib/generated/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import { mensajeDeError } from "@/lib/mensaje-error";
import { getTenantContext } from "@/lib/tenant";
import { EmailService } from "@/lib/sendEmail";
import { correoPlan } from "@/lib/templates/clinica";
import { diaEnZona, textoDia } from "@/lib/fecha-clinica";
import { getMarcaClinica } from "@/lib/tenant-branding";

type EtapaDatos = NonNullable<PlanTratamiento["etapas"]>[number];

/** Fechas de los seguimientos de cada etapa: una por repetición. Cada etapa empieza cuando termina la anterior. */
function calcularFechas(fechaInicio: Date, etapas: EtapaDatos[]): Date[][] {
  const base = new Date(fechaInicio);
  return etapas.map((etapa) => {
    const repeticiones = etapa.repeticiones ?? 1;
    const intervalo = etapa.intervaloDias ?? 30;
    const fechas = Array.from({ length: repeticiones }, (_, i) => {
      const fecha = new Date(base);
      fecha.setDate(fecha.getDate() + i * intervalo);
      return fecha;
    });
    base.setDate(base.getDate() + repeticiones * intervalo);
    return fechas;
  });
}

const camposEtapa = (etapa: EtapaDatos, orden: number) => ({
  nombre: etapa.nombre,
  descripcion: etapa.descripcion ?? null,
  orden,
  intervaloDias: etapa.intervaloDias ?? null,
  repeticiones: etapa.repeticiones ?? null,
  programarCita: etapa.programarCita ?? true,
  responsableMedicoId: etapa.responsableMedicoId ?? null,
});

const serviciosDeEtapa = (etapa: EtapaDatos, tenantId: string) =>
  etapa.servicios.map((servicio) => ({
    id: randomUUID(),
    tenantId,
    servicioId: servicio.servicioId,
    precioAplicado: servicio.precioAplicado,
    cantidad: servicio.cantidad,
  }));

const seguimientosNuevos = (fechas: Date[], pacienteId: string, tenantId: string) =>
  fechas.map((fechaProgramada) => ({ id: randomUUID(), tenantId, pacienteId, fechaProgramada, estado: "PENDIENTE" as SeguimientoEstado }));

const etapaNueva = (etapa: EtapaDatos, orden: number, fechas: Date[], pacienteId: string, tenantId: string) => ({
  id: randomUUID(),
  tenantId,
  ...camposEtapa(etapa, orden),
  servicios: { create: serviciosDeEtapa(etapa, tenantId) },
  seguimientos: { create: seguimientosNuevos(fechas, pacienteId, tenantId) },
});

/** El paciente, los médicos y los servicios deben ser de la clínica, y un servicio va una sola vez por etapa. */
async function validarPlan(tx: Prisma.TransactionClient, plan: PlanTratamiento) {
  const etapas = plan.etapas ?? [];
  for (const etapa of etapas) {
    if (new Set(etapa.servicios.map((s) => s.servicioId)).size < etapa.servicios.length) {
      throw new Error(`La etapa "${etapa.nombre}" tiene un servicio repetido. Déjalo una sola vez y sube la cantidad.`);
    }
  }

  const paciente = await tx.paciente.count({ where: await tenantWhere<Prisma.PacienteWhereInput>({ id: plan.pacienteId }) });
  if (!paciente) throw new Error("El paciente no existe en esta clínica.");

  const medicoIds = [...new Set([plan.medicoResponsableId, ...etapas.map((e) => e.responsableMedicoId)].filter((id): id is string => Boolean(id)))];
  if ((await tx.medico.count({ where: await tenantWhere<Prisma.MedicoWhereInput>({ idEmpleado: { in: medicoIds } }) })) < medicoIds.length) {
    throw new Error("El médico elegido no existe en esta clínica.");
  }

  const servicioIds = [...new Set(etapas.flatMap((e) => e.servicios.map((s) => s.servicioId)))];
  if ((await tx.servicio.count({ where: await tenantWhere<Prisma.ServicioWhereInput>({ id: { in: servicioIds } }) })) < servicioIds.length) {
    throw new Error("Uno de los servicios no existe en esta clínica.");
  }
}

/**
 * Obtiene todos los planes de tratamiento
 */
export async function getPlanesTratamiento(): Promise<PlanTratamiento[]> {
  await requirePermission("ver_planes_tratamiento", "ver_pacientes");
  try {
    const records = await prisma.planTratamiento.findMany({
      where: await tenantWhere<Prisma.PlanTratamientoWhereInput>(),
      include: {
        paciente: true,
        medicoResponsable: { include: { empleado: true } },
        etapas: {
          include: {
            servicios: { include: { servicio: true } },
            seguimientos: true,
          },
          orderBy: { orden: "asc" },
        },
      },
      orderBy: { createAt: "desc" },
    });

    return records.map((r) => {
      const etapas: PlanEtapa[] = r.etapas.map((e) => ({
        id: e.id,
        planId: e.planId,
        servicios: e.servicios.map((s) => ({
          id: s.id,
          servicioId: s.servicioId,
          precioAplicado: Number(s.precioAplicado),
          cantidad: s.cantidad,
          servicioNombre: s.servicio.nombre,
        })),
        servicioNombre: e.servicios.map((s) => s.servicio.nombre).join(", "),
        nombre: e.nombre,
        descripcion: e.descripcion,
        orden: e.orden,
        intervaloDias: e.intervaloDias ?? null,
        repeticiones: e.repeticiones ?? null,
        programarCita: e.programarCita,
        responsableMedicoId: e.responsableMedicoId ?? null,
        medicoNombre: e.responsableMedicoId ? undefined : undefined,
      }));

      const seguimientos: Seguimiento[] = r.etapas.flatMap((e) =>
        e.seguimientos.map((s) => ({
          id: s.id,
          etapaId: s.etapaId,
          pacienteId: s.pacienteId,
          fechaProgramada: s.fechaProgramada,
          fechaRealizada: s.fechaRealizada ?? null,
          estado: s.estado as SeguimientoEstado,
          nota: s.nota ?? null,
          citaId: s.citaId ?? null,
          etapaNombre: e.nombre,
          servicioNombre: e.servicios.map((servicio) => servicio.servicio.nombre).join(", "),
        }))
      );

      const totalSeguimientos = seguimientos.length;
      const seguimientosCompletados = seguimientos.filter((s) => s.estado === "REALIZADO").length;

      return {
        id: r.id,
        pacienteId: r.pacienteId,
        pacienteNombre: `${r.paciente.nombre} ${r.paciente.apellido}`,
        nombre: r.nombre,
        descripcion: r.descripcion,
        estado: r.estado as PlanEstado,
        fechaInicio: r.fechaInicio,
        fechaFin: r.fechaFin ?? null,
        medicoResponsableId: r.medicoResponsableId ?? null,
        medicoNombre: r.medicoResponsable
          ? `${r.medicoResponsable.empleado.nombre} ${r.medicoResponsable.empleado.apellido}`
          : undefined,
        etapas,
        seguimientos,
        totalEtapas: etapas.length,
        totalSeguimientos,
        seguimientosCompletados,
      };
    });
  } catch (error) {
    console.error("Error al obtener planes de tratamiento:", error);
    return [];
  }
}

/**
 * Obtiene los planes de un paciente
 */
export async function getPlanesByPaciente(pacienteId: string): Promise<PlanTratamiento[]> {
  await requirePermission("ver_planes_tratamiento", "ver_pacientes");
  const planes = await getPlanesTratamiento();
  return planes.filter((p) => p.pacienteId === pacienteId);
}

/**
 * Obtiene un plan por ID con todos sus detalles
 */
export async function getPlanById(id: string): Promise<PlanTratamiento | null> {
  await requirePermission("ver_planes_tratamiento", "editar_planes_tratamiento");
  const planes = await getPlanesTratamiento();
  return planes.find((p) => p.id === id) ?? null;
}

/**
 * Crea un nuevo plan de tratamiento con sus etapas y seguimientos. Si el correo falla, el plan ya está guardado:
 * se avisa, pero no se devuelve error, para que nadie lo cree otra vez.
 */
export async function createPlanTratamiento(
  data: PlanTratamiento,
  options?: { sendEmailToPaciente?: boolean }
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
    await requirePermission("crear_planes_tratamiento");
    const datos = PlanTratamientoSchema.parse(data);
    const { tenantId } = await getTenantContext();
    const planId = randomUUID();
    const etapas = datos.etapas ?? [];
    const fechas = calcularFechas(datos.fechaInicio, etapas);

    await prisma.$transaction(async (tx) => {
      await validarPlan(tx, datos);
      await tx.planTratamiento.create({
        data: {
          id: planId,
          tenantId,
          pacienteId: datos.pacienteId,
          nombre: datos.nombre,
          descripcion: datos.descripcion ?? null,
          estado: datos.estado as PlanEstado,
          fechaInicio: datos.fechaInicio,
          fechaFin: datos.fechaFin ?? null,
          medicoResponsableId: datos.medicoResponsableId ?? null,
          etapas: { create: etapas.map((etapa, i) => etapaNueva(etapa, i + 1, fechas[i], datos.pacienteId, tenantId)) },
        },
      });
    }, { timeout: 20000 });

    revalidatePath("/planes-tratamiento");
    revalidatePath(`/pacientes/${datos.pacienteId}/perfil`);

    if (options?.sendEmailToPaciente && !(await enviarCorreoPlan(planId)).success) {
      return { success: true, warning: "El plan se guardó, pero el correo no se envió. Puedes reenviarlo desde la lista de planes." };
    }
    return { success: true };
  } catch (error) {
    console.error("Error al crear plan de tratamiento:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo crear el plan. Intenta de nuevo.") };
  }
}

/**
 * Actualiza un plan de tratamiento. Las etapas que ya existían se conservan junto con sus seguimientos: lo realizado
 * no se toca, y de lo pendiente solo se agrega, se quita o se cambia de fecha lo que haga falta.
 */
export async function updatePlanTratamiento(
  id: string,
  data: PlanTratamiento
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    await requirePermission("editar_planes_tratamiento");
    const datos = PlanTratamientoSchema.parse(data);
    const { tenantId } = await getTenantContext();
    const etapas = datos.etapas ?? [];
    const fechas = calcularFechas(datos.fechaInicio, etapas);

    const pacienteAnterior = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM PlanTratamiento WHERE id = ${id} AND tenantId = ${tenantId} FOR UPDATE`;
      const plan = await tx.planTratamiento.findFirst({
        where: { id, tenantId },
        include: {
          etapas: { include: { seguimientos: { orderBy: { fechaProgramada: "asc" } } } },
          _count: { select: { financiamientos: true, ordenesCobro: true } },
        },
      });
      if (!plan) throw new Error("El plan ya no existe.");
      await validarPlan(tx, datos);

      if (datos.pacienteId !== plan.pacienteId) {
        const conAvances = plan.etapas.some((e) => e.seguimientos.some((s) => s.estado !== "PENDIENTE" || s.citaId));
        if (conAvances || plan._count.financiamientos || plan._count.ordenesCobro) {
          throw new Error("Este plan ya tiene citas, avances o cobros, así que no se puede pasar a otro paciente. Crea un plan nuevo.");
        }
      }

      const anteriores = new Map(plan.etapas.map((etapa) => [etapa.id, etapa]));
      const conservadas = new Set(etapas.map((e) => e.id).filter((etapaId): etapaId is string => Boolean(etapaId && anteriores.has(etapaId))));

      for (const etapa of plan.etapas.filter((e) => !conservadas.has(e.id))) {
        if (etapa.seguimientos.some((s) => s.estado !== "PENDIENTE")) {
          throw new Error(`La etapa "${etapa.nombre}" ya tiene seguimientos realizados y no se puede quitar.`);
        }
        await tx.planEtapa.delete({ where: { id: etapa.id } });
      }

      // El orden no se puede repetir dentro del plan: se apartan los números actuales antes de asignar los nuevos.
      await tx.planEtapa.updateMany({ where: { planId: id, tenantId }, data: { orden: { increment: 10000 } } });

      const usadas = new Set<string>();
      for (const [i, etapa] of etapas.entries()) {
        const anterior = etapa.id && !usadas.has(etapa.id) ? anteriores.get(etapa.id) : undefined;
        if (!anterior) {
          await tx.planEtapa.create({ data: { ...etapaNueva(etapa, i + 1, fechas[i], datos.pacienteId, tenantId), planId: id } });
          continue;
        }
        usadas.add(anterior.id);

        await tx.planEtapaServicio.deleteMany({ where: { etapaId: anterior.id, tenantId } });
        await tx.planEtapa.update({
          where: { id: anterior.id },
          data: { ...camposEtapa(etapa, i + 1), servicios: { create: serviciosDeEtapa(etapa, tenantId) } },
        });
        await ajustarSeguimientos(tx, anterior, etapa.nombre, fechas[i], datos.pacienteId, tenantId);
      }

      await tx.planTratamiento.update({
        where: { id },
        data: {
          pacienteId: datos.pacienteId,
          nombre: datos.nombre,
          descripcion: datos.descripcion ?? null,
          estado: datos.estado as PlanEstado,
          fechaInicio: datos.fechaInicio,
          fechaFin: datos.fechaFin ?? null,
          medicoResponsableId: datos.medicoResponsableId ?? null,
        },
      });
      return plan.pacienteId;
    }, { timeout: 20000 });

    revalidatePath("/planes-tratamiento");
    revalidatePath(`/planes-tratamiento/${id}`);
    for (const pacienteId of new Set([pacienteAnterior, datos.pacienteId])) revalidatePath(`/pacientes/${pacienteId}/perfil`);

    return { success: true };
  } catch (error) {
    console.error(`Error al actualizar plan con ID ${id}:`, error);
    return { success: false, error: mensajeDeError(error, "No se pudo guardar el plan. No se cambió nada; intenta de nuevo.") };
  }
}

/** Deja en la etapa un seguimiento por fecha, sin tocar los realizados. Si sobran, quita primero los pendientes sin cita. */
async function ajustarSeguimientos(
  tx: Prisma.TransactionClient,
  etapa: { id: string; seguimientos: { id: string; estado: SeguimientoEstado; citaId: string | null; pacienteId: string; fechaProgramada: Date }[] },
  nombre: string,
  fechas: Date[],
  pacienteId: string,
  tenantId: string
) {
  const pendiente = { tenantId, estado: "PENDIENTE" as SeguimientoEstado };
  const sobran = Math.max(etapa.seguimientos.length - fechas.length, 0);
  const quitar = etapa.seguimientos
    .filter((s) => s.estado === "PENDIENTE")
    .reverse()
    .sort((a, b) => Number(Boolean(a.citaId)) - Number(Boolean(b.citaId)))
    .slice(0, sobran)
    .map((s) => s.id);
  if (quitar.length < sobran) {
    const realizados = etapa.seguimientos.length - quitar.length;
    throw new Error(`La etapa "${nombre}" ya tiene ${realizados} seguimientos realizados: no puede tener menos repeticiones que esas.`);
  }

  if (quitar.length) {
    const { count } = await tx.seguimiento.deleteMany({ where: { ...pendiente, id: { in: quitar } } });
    if (count < quitar.length) throw new Error("Alguien acaba de cambiar este plan. Vuelve a abrirlo y repite el cambio.");
  }

  const quedan = etapa.seguimientos.filter((s) => !quitar.includes(s.id));
  for (const [i, seguimiento] of quedan.entries()) {
    if (seguimiento.estado !== "PENDIENTE") continue;
    if (seguimiento.fechaProgramada.getTime() === fechas[i].getTime() && seguimiento.pacienteId === pacienteId) continue;
    await tx.seguimiento.updateMany({ where: { ...pendiente, id: seguimiento.id }, data: { fechaProgramada: fechas[i], pacienteId } });
  }

  const faltan = seguimientosNuevos(fechas.slice(quedan.length), pacienteId, tenantId);
  if (faltan.length) await tx.seguimiento.createMany({ data: faltan.map((s) => ({ ...s, etapaId: etapa.id })) });
}

/**
 * Elimina un plan de tratamiento
 */
export async function deletePlanTratamiento(id: string): Promise<{ success: true } | { success: false; error: string }> {
  try {
  await requirePermission("editar_planes_tratamiento");
    if (!id) return { success: false, error: "ID del plan es requerido" };
    const deleted = await prisma.planTratamiento.deleteMany({ where: await tenantWhere<Prisma.PlanTratamientoWhereInput>({ id }) });
    if (deleted.count === 0) return { success: false, error: "Plan no válido para este tenant" };
    revalidatePath("/planes-tratamiento");
    return { success: true };
  } catch (error) {
    console.error(`Error al eliminar plan con ID ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido al eliminar plan" };
  }
}

/**
 * Actualiza el estado de un plan
 */
export async function updateEstadoPlan(id: string, estado: PlanEstado): Promise<{ success: true } | { success: false; error: string }> {
  try {
  await requirePermission("editar_planes_tratamiento");
    const updated = await prisma.planTratamiento.updateMany({
      where: await tenantWhere<Prisma.PlanTratamientoWhereInput>({ id }),
      data: { estado, fechaFin: estado === "COMPLETADO" || estado === "CANCELADO" ? new Date() : null },
    });

    if (updated.count === 0) return { success: false, error: "Plan no válido para este tenant" };
    revalidatePath("/planes-tratamiento");
    revalidatePath(`/planes-tratamiento/${id}`);
    return { success: true };
  } catch (error) {
    console.error(`Error al actualizar estado del plan ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}

/**
 * Envía un plan de tratamiento por correo desde la tabla de acciones
 */
export async function sendPlanTratamientoEmail(
  id: string
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    await requirePermission("ver_planes_tratamiento");
    return await enviarCorreoPlan(id);
  } catch (error) {
    return { success: false, error: mensajeDeError(error, "No se pudo enviar el correo.") };
  }
}

async function enviarCorreoPlan(id: string): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const plan = await prisma.planTratamiento.findFirst({
      where: await tenantWhere<Prisma.PlanTratamientoWhereInput>({ id }),
      include: {
        paciente: { select: { nombre: true, apellido: true, correo: true } },
        medicoResponsable: { select: { empleado: { select: { nombre: true, apellido: true } } } },
        etapas: { select: { nombre: true }, orderBy: { orden: "asc" } },
      },
    });

    if (!plan) return { success: false, error: "Plan no válido para este tenant" };
    if (!plan.paciente?.correo) {
      return { success: false, error: "El paciente no tiene correo registrado para enviar el plan." };
    }

    const medico = plan.medicoResponsable?.empleado;
    const { marca, envio, zona } = await getMarcaClinica((await getTenantContext()).tenantId);

    await new EmailService().sendMail({
      ...envio,
      to: plan.paciente.correo,
      subject: `Tu plan de tratamiento en ${marca.nombre}`,
      maxIntentos: 2,
      ...correoPlan({
        marca,
        paciente: `${plan.paciente.nombre} ${plan.paciente.apellido}`,
        plan: plan.nombre,
        inicio: textoDia(diaEnZona(plan.fechaInicio, zona), "d 'de' MMMM 'de' yyyy"),
        medico: medico ? `${medico.nombre} ${medico.apellido}` : null,
        etapas: plan.etapas.map((etapa) => etapa.nombre),
      }),
    });

    return { success: true };
  } catch (error) {
    console.error(`Error al enviar plan por email ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}

/**
 * Actualiza un seguimiento
 */
export async function updateSeguimiento(
  id: string,
  data: { estado?: SeguimientoEstado; fechaRealizada?: Date | null; nota?: string | null; citaId?: string | null }
): Promise<{ success: true } | { success: false; error: string }> {
  try {
  await requirePermission("editar_planes_tratamiento", "editar_citas");
    const seguimiento = await prisma.seguimiento.findFirst({
      where: await tenantWhere<Prisma.SeguimientoWhereInput>({ id }),
      include: { etapa: { include: { plan: true } } },
    });

    if (!seguimiento) return { success: false, error: "Seguimiento no válido para este tenant" };

    await prisma.seguimiento.update({
      where: { id: seguimiento.id },
      // Lo que no se envía no se toca: cambiar solo la nota no debe separar el seguimiento de su cita.
      data: { estado: data.estado, fechaRealizada: data.fechaRealizada, nota: data.nota, citaId: data.citaId },
    });
    revalidatePath("/planes-tratamiento");
    revalidatePath(`/planes-tratamiento/${seguimiento.etapa.planId}`);
    return { success: true };
  } catch (error) {
    console.error(`Error al actualizar seguimiento ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}

/**
 * Obtiene seguimientos pendientes de un paciente
 */
export async function getSeguimientosPendientes(pacienteId: string): Promise<Seguimiento[]> {
  await requirePermission("ver_planes_tratamiento", "ver_pacientes", "ver_citas");
  try {
    const records = await prisma.seguimiento.findMany({
      where: await tenantWhere<Prisma.SeguimientoWhereInput>({ pacienteId, estado: "PENDIENTE" }),
      include: {
        etapa: {
          include: {
            servicios: { include: { servicio: true } },
            plan: true,
          },
        },
      },
      orderBy: { fechaProgramada: "asc" },
    });

    return records.map((s) => ({
      id: s.id,
      etapaId: s.etapaId,
      pacienteId: s.pacienteId,
      fechaProgramada: s.fechaProgramada,
      fechaRealizada: s.fechaRealizada ?? null,
      estado: s.estado as SeguimientoEstado,
      nota: s.nota ?? null,
      citaId: s.citaId ?? null,
      planNombre: s.etapa.plan.nombre,
      etapaNombre: s.etapa.nombre,
      servicioNombre: s.etapa.servicios
        .map((servicio) => servicio.servicio.nombre)
        .join(", "),
      servicios: s.etapa.servicios.map((servicio) => ({
        id: servicio.id,
        servicioId: servicio.servicioId,
        precioAplicado: Number(servicio.precioAplicado),
        cantidad: servicio.cantidad,
        servicioNombre: servicio.servicio.nombre,
      })),
    }));
  } catch (error) {
    console.error("Error al obtener seguimientos pendientes:", error);
    return [];
  }
}

/**
 * Obtiene servicios activos para select
 */
export async function getServiciosActivos(): Promise<{ id: string; nombre: string; precioBase: number; duracionMin: number }[]> {
  try {
    const servicios = await prisma.servicio.findMany({
      where: await tenantWhere<Prisma.ServicioWhereInput>({ activo: true }),
      select: { id: true, nombre: true, precioBase: true, duracionMin: true },
      orderBy: { nombre: "asc" },
    });

    return servicios.map((s) => ({ id: s.id, nombre: s.nombre, precioBase: Number(s.precioBase), duracionMin: s.duracionMin }));
  } catch (error) {
    console.error("Error al obtener servicios activos:", error);
    return [];
  }
}
