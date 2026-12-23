import "server-only";

import { PLATFORM_PERMISSIONS } from "@/lib/permission-catalog";
import { prisma } from "@/lib/prisma";

/** Rol que administra el sitio completo. Ninguna clínica cliente puede crear un rol con este nombre. */
export const ROL_DEL_SITIO = "OwnerPlatform";

export const PERMISOS_DEL_SITIO = PLATFORM_PERMISSIONS.map((permiso) => permiso.nombre);
const ES_DEL_SITIO = new Set(PERMISOS_DEL_SITIO);

export const esPermisoDelSitio = (nombre: string) => ES_DEL_SITIO.has(nombre);

/**
 * Los permisos del sitio dan poder sobre todas las clínicas, así que solo valen en la clínica que administra
 * el sitio: la de `PLATFORM_TENANT_SLUG` o, si no está configurada, la que tiene el rol del sitio.
 */
export async function esClinicaDelSitio(clinica: { id: string; slug: string }): Promise<boolean> {
  const configurada = process.env.PLATFORM_TENANT_SLUG?.trim().toLowerCase();
  if (configurada) return clinica.slug === configurada;

  const duenas = await prisma.rol.findMany({
    where: { nombre: ROL_DEL_SITIO, activo: true, permisos: { some: { permiso: { nombre: "gestionar_tenants" } } } },
    select: { tenantId: true },
  });
  return duenas.length === 0 || duenas.some((rol) => rol.tenantId === clinica.id);
}
