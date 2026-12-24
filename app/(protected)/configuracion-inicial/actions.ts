"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import { tieneOdontologia } from "@/lib/especialidad";
import { falloAlGuardar, type Resultado } from "@/lib/errores-accion";
import { prisma, prismaSinBitacora } from "@/lib/prisma";
import { renovarSesion } from "@/lib/session";
import { ConsultorioSchema, ProfesionalSchema, ServiciosSchema, type ProfesionalDatos, type ServicioInicial } from "./schema";

const PUESTO = "Profesional clínico";

/** Crea de una vez lo que un profesional necesita para atender: puesto, especialidad y ficha de empleado. */
export async function guardarProfesional(entrada: ProfesionalDatos): Promise<Resultado> {
  try {
    const session = await requirePermission("crear_medicos");
    await requirePermission("crear_empleados");
    const tenantId = session.TenantId!;
    const odontologia = await tieneOdontologia();
    const { soyYo, profesion, ...persona } = ProfesionalSchema.parse(entrada);

    // Sin la bitácora automática: escribe por otra conexión y esperaría al usuario que aquí se está modificando.
    const ligado = await prismaSinBitacora.$transaction(async (tx) => {
      const puesto =
        (await tx.puesto.findFirst({ where: { tenantId, Nombre: PUESTO }, select: { Id: true } })) ??
        (await tx.puesto.create({ data: { Id: randomUUID(), tenantId, Nombre: PUESTO, Descripcion: "Atiende pacientes", Activo: true } }));
      const especialidad =
        (await tx.profesion.findFirst({ where: { tenantId, nombre: profesion }, select: { id: true } })) ??
        (await tx.profesion.create({ data: { id: randomUUID(), tenantId, nombre: profesion, activo: true } }));

      const usuario = soyYo ? await tx.usuarios.findFirst({ where: { id: session.IdUser, tenantId, empleado_id: null }, select: { id: true, correo: true } }) : null;
      const empleado = await tx.empleados.create({
        data: { id: randomUUID(), tenantId, ...persona, correo: usuario?.correo ?? "", puesto_id: puesto.Id, Vacaciones: 0, activo: true },
      });
      await tx.medico.create({ data: { id: randomUUID(), tenantId, idEmpleado: empleado.id, profesionId: especialidad.id, odontologia, activo: true } });
      if (usuario) await tx.usuarios.update({ where: { id: usuario.id }, data: { empleado_id: empleado.id } });

      // Si los servicios se crearon antes, este profesional también los ofrece.
      const servicios = await tx.servicio.findMany({ where: { tenantId, medicosServicios: { none: {} } }, select: { id: true } });
      if (servicios.length) await tx.medicoServicio.createMany({ data: servicios.map(({ id }) => ({ medicoId: empleado.id, servicioId: id })) });

      await tx.auditLog.create({
        data: {
          tenantId, usuarioId: session.IdUser, usuarioNombre: session.User, accion: "CREAR", entidad: "Medico", entidadId: empleado.id,
          resumen: "Profesional agregado en los primeros pasos",
          detalle: `Se creó la ficha de ${persona.nombre} ${persona.apellido}, ${profesion}.`,
        },
      });
      return Boolean(usuario);
    });
    // La sesión guarda de qué empleado es.
    if (ligado) await renovarSesion();
    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    return falloAlGuardar(error, { repetido: "Ya hay una persona con ese número de identidad.", general: "No se pudo guardar. Intenta de nuevo." });
  }
}

export async function guardarConsultorio(nombre: string): Promise<Resultado> {
  try {
    const session = await requirePermission("crear_consultorios");
    await prisma.consultorio.create({ data: { id: randomUUID(), tenantId: session.TenantId, ...ConsultorioSchema.parse({ nombre }), activo: true } });
    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    return falloAlGuardar(error, { repetido: "Ya tienes un consultorio con ese nombre.", general: "No se pudo guardar el consultorio. Intenta de nuevo." });
  }
}

export async function guardarServicios(entrada: ServicioInicial[]): Promise<Resultado> {
  try {
    const session = await requirePermission("crear_servicios");
    const tenantId = session.TenantId!;
    const servicios = ServiciosSchema.parse(entrada);
    const medicos = await prisma.medico.findMany({ where: { tenantId, activo: true }, select: { idEmpleado: true } });

    await prisma.$transaction(async (tx) => {
      for (const servicio of servicios) {
        await tx.servicio.create({
          data: { id: randomUUID(), tenantId, ...servicio, activo: true, medicosServicios: { create: medicos.map(({ idEmpleado }) => ({ medicoId: idEmpleado })) } },
        });
      }
    });
    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    return falloAlGuardar(error, { repetido: "Hay dos servicios con el mismo nombre.", general: "No se pudieron guardar los servicios. Intenta de nuevo." });
  }
}
