"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import { Prisma } from "@/lib/generated/prisma";
import { mensajeDeError } from "@/lib/mensaje-error";
import { prisma } from "@/lib/prisma";
import { paqueteSchema, type PaqueteInput } from "./schema";

type Resultado = { success: true } | { success: false; error: string };

function actualizarPantallas() {
  revalidatePath("/paquetes");
  revalidatePath("/tenants");
  revalidatePath("/registro-clinica");
  revalidatePath("/");
}

const datosDe = (input: PaqueteInput) => {
  const { descripcion, trialDias, ...datos } = paqueteSchema.parse(input);
  return { ...datos, descripcion: descripcion || null, trialActivo: trialDias > 0, trialDias };
};

function fallo(error: unknown, general: string): Resultado {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { success: false, error: "Ya existe un paquete con ese nombre." };
  console.error(general, error);
  return { success: false, error: mensajeDeError(error, general) };
}

/** Los paquetes con cuántas clínicas activas usa cada uno. */
export async function getPaquetes() {
  await requirePermission("ver_paquetes");
  const paquetes = await prisma.paquete.findMany({
    orderBy: [{ activo: "desc" }, { precio: "asc" }],
    include: { _count: { select: { tenants: { where: { activo: true } } } } },
  });
  return paquetes.map((paquete) => ({
    id: paquete.id,
    nombre: paquete.nombre,
    descripcion: paquete.descripcion ?? "",
    precio: Number(paquete.precio),
    precioTrimestral: Number(paquete.precioTrimestral ?? 0) || null,
    precioSemestral: Number(paquete.precioSemestral ?? 0) || null,
    precioAnual: Number(paquete.precioAnual ?? 0) || null,
    maxUsuarios: paquete.maxUsuarios,
    trialDias: paquete.trialActivo ? paquete.trialDias : 0,
    activo: paquete.activo,
    clinicas: paquete._count.tenants,
  }));
}

export type Paquete = Awaited<ReturnType<typeof getPaquetes>>[number];

export async function guardarPaquete(id: string | null, input: PaqueteInput): Promise<Resultado> {
  try {
    await requirePermission("gestionar_paquetes");
    const datos = datosDe(input);
    if (id) await prisma.paquete.update({ where: { id }, data: datos });
    else await prisma.paquete.create({ data: { id: randomUUID(), ...datos, activo: true } });
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    return fallo(error, "No se pudo guardar el paquete. Intenta de nuevo.");
  }
}

export async function cambiarEstadoPaquete(id: string, activo: boolean): Promise<Resultado> {
  try {
    await requirePermission("gestionar_paquetes");
    await prisma.paquete.update({ where: { id }, data: { activo: activo === true } });
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    return fallo(error, "No se pudo cambiar el paquete. Intenta de nuevo.");
  }
}

const SUGERIDOS: PaqueteInput[] = [
  { nombre: "Starter", descripcion: "Ideal para consultorios pequeños que inician su digitalización.", maxUsuarios: 5, precio: 79, precioTrimestral: 219, precioSemestral: 414, precioAnual: 756, trialDias: 14 },
  { nombre: "Growth", descripcion: "Pensado para clínicas en crecimiento con más personal clínico y administrativo.", maxUsuarios: 15, precio: 149, precioTrimestral: 414, precioSemestral: 774, precioAnual: 1428, trialDias: 14 },
  { nombre: "Scale", descripcion: "Para clínicas de alto volumen que requieren operación multiusuario robusta.", maxUsuarios: 40, precio: 299, precioTrimestral: 834, precioSemestral: 1554, precioAnual: 2868, trialDias: 14 },
];

/** Punto de partida cuando todavía no hay ningún paquete. */
export async function crearPaquetesSugeridos(): Promise<Resultado> {
  try {
    await requirePermission("gestionar_paquetes");
    if (await prisma.paquete.count()) return { success: false, error: "Ya hay paquetes creados." };
    await prisma.paquete.createMany({ data: SUGERIDOS.map((paquete) => ({ id: randomUUID(), ...datosDe(paquete), activo: true })) });
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    return fallo(error, "No se pudieron crear los paquetes. Intenta de nuevo.");
  }
}
