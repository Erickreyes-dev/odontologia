"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import { falloAlGuardar, type Resultado } from "@/lib/errores-accion";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { ServicioSchema, type ServicioDatos } from "./schema";

const fallo = (error: unknown) =>
  falloAlGuardar(error, { repetido: "Ya tienes un servicio con ese nombre.", general: "No se pudo guardar el servicio. Intenta de nuevo." });

export async function guardarServicio(id: string | null, entrada: ServicioDatos): Promise<Resultado> {
  try {
    await requirePermission(id ? "editar_servicios" : "crear_servicios");
    const { medicos, descripcion, ...datos } = ServicioSchema.parse(entrada);

    const elegidos = new Map(medicos.map((medico) => [medico.idEmpleado, medico.porcentajeHonorario]));
    const existentes = await prisma.medico.count({ where: await tenantWhere<Prisma.MedicoWhereInput>({ idEmpleado: { in: [...elegidos.keys()] } }) });
    if (existentes !== elegidos.size) return { success: false, error: "Uno de los profesionales ya no está en tu clínica. Recarga la página." };

    const campos = { ...datos, descripcion: descripcion || null };
    const asignados = [...elegidos].map(([medicoId, porcentajeHonorario]) => ({ medicoId, porcentajeHonorario }));

    if (id) {
      const servicio = await prisma.servicio.findFirst({ where: await tenantWhere<Prisma.ServicioWhereInput>({ id }), select: { id: true } });
      if (!servicio) return { success: false, error: "Este servicio ya no existe." };
      await prisma.servicio.update({ where: { id: servicio.id }, data: { ...campos, medicosServicios: { deleteMany: {}, create: asignados } } });
    } else {
      await prisma.servicio.create({ data: await withTenantData({ id: randomUUID(), ...campos, activo: true, medicosServicios: { create: asignados } }) });
    }
    revalidatePath("/servicios");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}

export async function cambiarServicio(id: string, cambio: { activo?: boolean; mostrarEnLanding?: boolean }): Promise<Resultado> {
  try {
    await requirePermission("editar_servicios");
    const { count } = await prisma.servicio.updateMany({
      where: await tenantWhere<Prisma.ServicioWhereInput>({ id: String(id) }),
      data: {
        ...(typeof cambio.activo === "boolean" && { activo: cambio.activo }),
        ...(typeof cambio.mostrarEnLanding === "boolean" && { mostrarEnLanding: cambio.mostrarEnLanding }),
      },
    });
    if (!count) return { success: false, error: "Este servicio ya no existe." };
    revalidatePath("/servicios");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}
