import "server-only";

import { randomUUID } from "crypto";
import type { Prisma } from "@/lib/generated/prisma";
import { TENANT_PERMISSIONS, type PermissionSeed } from "@/lib/permission-catalog";
import { prisma } from "@/lib/prisma";

/** Crea los permisos del catálogo que falten y devuelve sus identificadores. Los permisos son comunes a todas las clínicas. */
export async function asegurarPermisos(catalogo: PermissionSeed[] = TENANT_PERMISSIONS): Promise<string[]> {
  const nombres = catalogo.map((permiso) => permiso.nombre);
  const buscar = () => prisma.permiso.findMany({ where: { nombre: { in: nombres } }, select: { id: true, nombre: true, activo: true } });

  let permisos = await buscar();
  if (permisos.length < nombres.length) {
    const hay = new Set(permisos.map((permiso) => permiso.nombre));
    await prisma.permiso.createMany({
      data: catalogo.filter((permiso) => !hay.has(permiso.nombre)).map((permiso) => ({ id: randomUUID(), ...permiso, activo: true })),
      skipDuplicates: true,
    });
    permisos = await buscar();
  }
  const apagados = permisos.filter((permiso) => !permiso.activo).map((permiso) => permiso.id);
  if (apagados.length) await prisma.permiso.updateMany({ where: { id: { in: apagados } }, data: { activo: true } });
  return permisos.map((permiso) => permiso.id);
}

/** Rol principal de una clínica, con todos los permisos de clínica y ninguno del sitio. */
export async function crearRolAdministrador(tx: Prisma.TransactionClient, tenantId: string, permisoIds: string[]) {
  const rol = await tx.rol.create({
    data: {
      id: randomUUID(),
      tenantId,
      nombre: "AdministradorTenant",
      descripcion: "Administrador principal de la clínica",
      activo: true,
    },
  });
  await tx.rolPermiso.createMany({ data: permisoIds.map((permisoId) => ({ id: randomUUID(), rolId: rol.id, permisoId })) });
  return rol;
}
