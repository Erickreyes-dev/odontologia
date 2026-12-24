"use server";

import { requirePermission } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { Medico, MedicoSchema } from "./schema";
import { Prisma } from "@/lib/generated/prisma";
import { tieneOdontologia } from "@/lib/especialidad";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";

/**
 * Obtiene todos los médicos
 */
export async function getMedicos(): Promise<Medico[]> {
  try {
    const records = await prisma.medico.findMany({
      where: await tenantWhere<Prisma.MedicoWhereInput>(),
      include: {
        empleado: true,  // Lo incluimos solo para tener la referencia
        profesion: true,
      },
    });

    return records.map(r => ({
      idEmpleado: r.idEmpleado,
      profesionId: r.profesionId,
      activo: r.activo,
      createAt: r.createAt,
      updateAt: r.updateAt,
      // Solo incluyo los campos mínimos de empleado y profesion
      empleado: r.empleado
        ? {
          id: r.empleado.id,
          nombre: r.empleado.nombre,
          apellido: r.empleado.apellido,
          activo: r.empleado.activo,
        }
        : undefined,
      profesion: r.profesion
        ? {
          id: r.profesion.id,
          nombre: r.profesion.nombre,
          descripcion: r.profesion.descripcion ?? "",
          activo: r.profesion.activo,
        }
        : undefined,
    }));
  } catch (error) {
    console.error("Error al obtener los médicos:", error);
    return [];
  }
}

/**
 * Obtiene solo los médicos activos
 */
export async function getMedicosActivos(): Promise<Medico[]> {
  try {
    const records = await prisma.medico.findMany({
      where: await tenantWhere<Prisma.MedicoWhereInput>({ activo: true }),
      include: { empleado: true, profesion: true },
    });
    return records.map(r => ({
      idEmpleado: r.idEmpleado,
      profesionId: r.profesionId,
      activo: r.activo,
      createAt: r.createAt,
      updateAt: r.updateAt,
      // Solo incluyo los campos mínimos de empleado y profesion
      empleado: r.empleado
        ? {
          id: r.empleado.id,
          nombre: r.empleado.nombre,
          apellido: r.empleado.apellido,
          activo: r.empleado.activo,
        }
        : undefined,
      profesion: r.profesion
        ? {
          id: r.profesion.id,
          nombre: r.profesion.nombre,
          descripcion: r.profesion.descripcion ?? "",
          activo: r.profesion.activo,
        }
        : undefined,
    }));
  } catch (error) {
    console.error("Error al obtener médicos activos:", error);
    return [];
  }
}

/**
 * Obtiene un médico por IDEmpleado
 */
export async function getMedicoById(idEmpleado: string): Promise<Medico | null> {
  try {
    const r = await prisma.medico.findFirst({
      where: await tenantWhere<Prisma.MedicoWhereInput>({ idEmpleado }),
      include: { empleado: true, profesion: true },
    });
    if (!r) return null;
    return {
      id: r.id,
      idEmpleado: r.idEmpleado,
      profesionId: r.profesionId,
      activo: r.activo,
      odontologia: r.odontologia,
      numeroColegiado: r.numeroColegiado,
      createAt: r.createAt,
      updateAt: r.updateAt,
    };
  } catch (error) {
    console.error(`Error al obtener médico con IDEmpleado ${idEmpleado}:`, error);
    return null;
  }
}

/**
 * Crea un nuevo médico
 */
export async function createMedico(data: Medico): Promise<{ success: true; data: Medico } | { success: false; error: string }> {
  try {
  await requirePermission("crear_medicos");
    const validatedData = MedicoSchema.parse({
      ...data,
      activo: data.activo ?? true,
    });

    const r = await prisma.medico.create({
      data: await withTenantData({
        idEmpleado: validatedData.idEmpleado,
        profesionId: validatedData.profesionId,
        activo: validatedData.activo,
        numeroColegiado: validatedData.numeroColegiado || null,
        // En un consultorio general nadie atiende odontología: si después se activa el módulo, se marca a quien sí.
        odontologia: (await tieneOdontologia()) && (validatedData.odontologia ?? true),
      }),
    });

    const result = {
      idEmpleado: r.idEmpleado,
      profesionId: r.profesionId,
      activo: r.activo,
      createAt: r.createAt,
      updateAt: r.updateAt,
    };

    revalidatePath("/medicos");

    return { success: true, data: result };
  } catch (error) {
    console.error("Error al crear médico:", error);
    if (error instanceof Error) return { success: false, error: error.message };
    return { success: false, error: "Error desconocido al crear médico" };
  }
}

/**
 * Actualiza un médico existente
 */
export async function updateMedico(
  id: string,
  data: Partial<Medico>
): Promise<{ success: true; data: Medico } | { success: false; error: string }> {
  try {
  await requirePermission("editar_medicos");
    if (!id) return { success: false, error: "ID del empleado es requerido" };

    const validatedData = MedicoSchema.partial().parse(data);

    const existing = await prisma.medico.findFirst({ where: await tenantWhere<Prisma.MedicoWhereInput>({ id }) });
    if (!existing) return { success: false, error: "Médico no encontrado en la clínica" };

    const r = await prisma.medico.update({
      where: { id: existing.id },
      data: {
        ...(validatedData.profesionId && { profesionId: validatedData.profesionId }),
        ...(validatedData.activo !== undefined && { activo: validatedData.activo }),
        ...(validatedData.numeroColegiado !== undefined && { numeroColegiado: validatedData.numeroColegiado || null }),
        ...(validatedData.odontologia !== undefined && (await tieneOdontologia()) && { odontologia: validatedData.odontologia }),
      },
    });

    const result = {
      idEmpleado: r.idEmpleado,
      profesionId: r.profesionId,
      activo: r.activo,
      createAt: r.createAt,
      updateAt: r.updateAt,
    };

    revalidatePath("/medicos");
    revalidatePath(`/medicos/${id}/edit`);

    return { success: true, data: result };
  } catch (error) {
    console.error(`Error al actualizar médico con IDEmpleado ${id}:`, error);
    if (error instanceof Error) return { success: false, error: error.message };
    return { success: false, error: "Error desconocido al actualizar médico" };
  }
}

/**
 * Elimina un médico por IDEmpleado
 */
export async function deleteMedico(
  id: string
): Promise<{ success: true } | { success: false; error: string }> {
  try {
  await requirePermission("editar_medicos");
    if (!id) return { success: false, error: "ID del medico es requerido" };

    await prisma.medico.deleteMany({
      where: await tenantWhere<Prisma.MedicoWhereInput>({ id }),
    });

    revalidatePath("/medicos");

    return { success: true };
  } catch (error) {
    console.error(`Error al eliminar médico con IdMedico ${id}:`, error);
    if (error instanceof Error) return { success: false, error: error.message };
    return { success: false, error: "Error desconocido al eliminar médico" };
  }
}
