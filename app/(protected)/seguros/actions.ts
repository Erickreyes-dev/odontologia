"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import { falloAlGuardar, type Resultado } from "@/lib/errores-accion";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { SeguroSchema, type SeguroDatos } from "./schema";

const fallo = (error: unknown) =>
  falloAlGuardar(error, { repetido: "Ya tienes un seguro con ese nombre.", general: "No se pudo guardar el seguro. Intenta de nuevo." });

export async function guardarSeguro(id: string | null, entrada: SeguroDatos): Promise<Resultado> {
  try {
    await requirePermission(id ? "editar_seguros" : "crear_seguros");
    const { nombre, descripcion } = SeguroSchema.parse(entrada);
    const campos = { nombre, descripcion: descripcion || null };

    if (id) {
      const { count } = await prisma.seguro.updateMany({ where: await tenantWhere<Prisma.SeguroWhereInput>({ id }), data: campos });
      if (!count) return { success: false, error: "Este seguro ya no existe." };
    } else {
      await prisma.seguro.create({ data: await withTenantData({ id: randomUUID(), ...campos, activo: true }) });
    }
    revalidatePath("/seguros");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}

export async function activarSeguro(id: string, activo: boolean): Promise<Resultado> {
  try {
    await requirePermission("editar_seguros");
    const { count } = await prisma.seguro.updateMany({ where: await tenantWhere<Prisma.SeguroWhereInput>({ id: String(id) }), data: { activo: activo === true } });
    if (!count) return { success: false, error: "Este seguro ya no existe." };
    revalidatePath("/seguros");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}

/** Solo se elimina si ningún paciente lo tiene. */
export async function eliminarSeguro(id: string): Promise<Resultado> {
  try {
    await requirePermission("editar_seguros");
    const { count } = await prisma.seguro.deleteMany({ where: await tenantWhere<Prisma.SeguroWhereInput>({ id: String(id), pacientes: { none: {} } }) });
    if (!count) return { success: false, error: "No se puede eliminar porque hay pacientes con este seguro. Desactívalo para que ya no se pueda elegir." };
    revalidatePath("/seguros");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}
