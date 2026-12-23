"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import { falloAlGuardar, type Resultado } from "@/lib/errores-accion";
import { instante } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { getZonaClinica } from "@/lib/zona-clinica";
import { PromocionSchema, sumarServicios, type PromocionDatos } from "./schema";

const fallo = (error: unknown) =>
  falloAlGuardar(error, { repetido: "Ya tienes una promoción con ese nombre.", general: "No se pudo guardar la promoción. Intenta de nuevo." });

export async function guardarPromocion(id: string | null, entrada: PromocionDatos): Promise<Resultado> {
  try {
    await requirePermission(id ? "editar_promociones" : "crear_promociones");
    const { servicios, desde, hasta, descripcion, ...datos } = PromocionSchema.parse(entrada);

    const existentes = await prisma.servicio.count({ where: await tenantWhere<Prisma.ServicioWhereInput>({ id: { in: servicios.map((servicio) => servicio.servicioId) } }) });
    if (existentes !== servicios.length) return { success: false, error: "Uno de los servicios ya no existe en tu clínica. Recarga la página." };

    const zona = await getZonaClinica();
    const campos = {
      ...datos,
      descripcion: descripcion || null,
      precioReferencial: sumarServicios(servicios),
      fechaInicio: desde ? instante(desde, "00:00:00", zona) : null,
      fechaFin: hasta ? instante(hasta, "23:59:59", zona) : null,
    };
    const incluidos = servicios.map((servicio) => ({ id: randomUUID(), ...servicio }));

    if (id) {
      const promocion = await prisma.promocion.findFirst({ where: await tenantWhere<Prisma.PromocionWhereInput>({ id }), select: { id: true } });
      if (!promocion) return { success: false, error: "Esta promoción ya no existe." };
      await prisma.promocion.update({ where: { id: promocion.id }, data: { ...campos, servicios: { deleteMany: {}, create: incluidos } } });
    } else {
      await prisma.promocion.create({ data: await withTenantData({ id: randomUUID(), ...campos, activo: true, servicios: { create: incluidos } }) });
    }
    revalidatePath("/promociones");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}

export async function cambiarPromocion(id: string, cambio: { activo?: boolean; mostrarEnLanding?: boolean }): Promise<Resultado> {
  try {
    await requirePermission("editar_promociones");
    const { count } = await prisma.promocion.updateMany({
      where: await tenantWhere<Prisma.PromocionWhereInput>({ id: String(id) }),
      data: {
        ...(typeof cambio.activo === "boolean" && { activo: cambio.activo }),
        ...(typeof cambio.mostrarEnLanding === "boolean" && { mostrarEnLanding: cambio.mostrarEnLanding }),
      },
    });
    if (!count) return { success: false, error: "Esta promoción ya no existe." };
    revalidatePath("/promociones");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}
