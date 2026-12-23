
"use server";
import { ROL_DEL_SITIO } from "@/lib/plataforma";
import { requirePermission } from "@/lib/authz";
import { prisma } from "@/lib/prisma"; // Asegúrate de importar correctamente tu cliente de Prisma
import { randomUUID } from "crypto";
import { PermisosRol, Rol as RolDTO } from "./schema";
import { Prisma } from "@/lib/generated/prisma";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { PLATFORM_PERMISSIONS, TENANT_PERMISSIONS } from "@/lib/permission-catalog";

export async function getRolesPermisos(): Promise<RolDTO[]> {
  await requirePermission("ver_roles");
  try {
    const roles = await prisma.rol.findMany({
      where: await tenantWhere<Prisma.RolWhereInput>(),
      include: {
        permisos: {
          include: {
            permiso: true,
          },
        },
      },
    });

    // Mapear al DTO
    return roles.map((r) => ({
      id: r.id,
      nombre: r.nombre,
      descripcion: r.descripcion,
      activo: r.activo,
      permisos: r.permisos.map((rp): PermisosRol => ({
        id: rp.permiso.id,
        nombre: rp.permiso.nombre,
      })),
    }));
  } catch (error) {
    console.error("Error al obtener los roles y permisos:", error);
    return [];
  }
}

export async function getRolesPermisosActivos(): Promise<RolDTO[]> {
  await requirePermission("ver_roles", "crear_usuario", "editar_usuario");
  try {
    const roles = await prisma.rol.findMany({
      where: await tenantWhere<Prisma.RolWhereInput>(),
      include: {
        permisos: {
          include: {
            permiso: true,
          },
        },
      },
    });

    // Mapear al DTO
    return roles.map((r) => ({
      id: r.id,
      nombre: r.nombre,
      descripcion: r.descripcion,
      activo: r.activo,
      permisos: r.permisos.map((rp): PermisosRol => ({
        id: rp.permiso.id,
        nombre: rp.permiso.nombre,
      })),
    }));
  } catch (error) {
    console.error("Error al obtener los roles y permisos:", error);
    return [];
  }
}

const TENANT_PERMISSION_NAMES = new Set(TENANT_PERMISSIONS.map((permission) => permission.nombre));
const PLATFORM_PERMISSION_NAMES = new Set(PLATFORM_PERMISSIONS.map((permission) => permission.nombre));

/**
 * Devuelve solo los IDs de permisos que el usuario puede asignar: los del catálogo de clínica y,
 * únicamente para administradores de plataforma, los de plataforma. Evita que una clínica
 * se asigne permisos globales (p. ej. gestionar_tenants) enviando su ID directamente.
 */
async function filterAssignablePermisoIds(ids: string[], sessionPermisos: string[]) {
  const uniqueIds = [...new Set(ids.filter((id) => typeof id === "string" && id))];
  if (!uniqueIds.length) return [];

  const canAssignPlatform = sessionPermisos.includes("gestionar_tenants");
  const permisos = await prisma.permiso.findMany({
    where: { id: { in: uniqueIds }, activo: true },
    select: { id: true, nombre: true },
  });

  return permisos
    .filter((permiso) => TENANT_PERMISSION_NAMES.has(permiso.nombre) || (canAssignPlatform && PLATFORM_PERMISSION_NAMES.has(permiso.nombre)))
    .map((permiso) => permiso.id);
}

export async function putRol({ rol }: { rol: RolDTO }): Promise<RolDTO | null> {
  const session = await requirePermission("editar_roles");

  try {
    const existing = await prisma.rol.findFirst({
      where: await tenantWhere<Prisma.RolWhereInput>({ id: rol.id! }),
      include: { permisos: { include: { permiso: { select: { id: true, nombre: true } } } } },
    });
    if (!existing) return null;
    // Con ese nombre, la clínica pasaría por la que administra el sitio.
    if (rol.nombre.trim().toLowerCase() === ROL_DEL_SITIO.toLowerCase() && existing.nombre !== ROL_DEL_SITIO) return null;

    const assignableIds = await filterAssignablePermisoIds(
      rol.permisos.map((p: PermisosRol) => p.id),
      session.Permiso ?? []
    );
    // Los permisos de plataforma que el rol ya tenía se conservan (la pantalla no los muestra).
    const preservedPlatformIds = existing.permisos
      .filter((rp) => PLATFORM_PERMISSION_NAMES.has(rp.permiso.nombre))
      .map((rp) => rp.permiso.id);
    const permisosCreate = [...new Set([...assignableIds, ...preservedPlatformIds])].map((id) => ({
      permiso: { connect: { id } },
    }));

    const updated = await prisma.rol.update({
      where: { id: existing.id },
      data: {
        nombre: rol.nombre,
        descripcion: rol.descripcion,
        activo: rol.activo ?? true,
        permisos: {
          // 1) Eliminamos todas las filas RolPermiso existentes
          deleteMany: {},
          // 2) Creamos las nuevas relaciones
          create: permisosCreate,
        },
      },
      include: {
        permisos: {
          include: {
            permiso: true,
          },
        },
      },
    });

    // Mapear la respuesta de Prisma a tu DTO
    return {
      id: updated.id,
      nombre: updated.nombre,
      descripcion: updated.descripcion,
      activo: updated.activo,
      permisos: updated.permisos.map((rp) => ({
        id: rp.permiso.id,
        nombre: rp.permiso.nombre,
      })),
    };
  } catch (error) {
    console.error("Error al actualizar el rol:", error);
    return null;
  }
}



export async function getRolPermisoById(id: string): Promise<RolDTO | null> {
  await requirePermission("ver_roles", "editar_roles");
  try {
    const rol = await prisma.rol.findFirst({
      where: await tenantWhere<Prisma.RolWhereInput>({ id }),
      include: {
        permisos: {
          include: {
            permiso: true,
          },
        },
      },
    });

    if (!rol) {
      return null;
    }

    return {
      id: rol.id,
      nombre: rol.nombre,
      descripcion: rol.descripcion,
      activo: rol.activo,
      permisos: rol.permisos.map((rp): PermisosRol => ({
        id: rp.permiso.id,
        nombre: rp.permiso.nombre,
      })),
    };
  } catch (error) {
    console.error("Error al obtener el rol por ID:", error);
    return null;
  }
}


export async function postRol({
  rol,
}: {
  rol: RolDTO;
}): Promise<RolDTO | null> {
  try {
    const session = await requirePermission("crear_roles");
    if (rol.nombre.trim().toLowerCase() === ROL_DEL_SITIO.toLowerCase()) return null;
    const assignableIds = await filterAssignablePermisoIds(
      rol.permisos.map((p: PermisosRol) => p.id),
      session.Permiso ?? []
    );
    const created = await prisma.rol.create({
      data: await withTenantData({
        // Generamos un UUID para el rol
        id: randomUUID(),
        nombre: rol.nombre,
        descripcion: rol.descripcion,
        activo: rol.activo ?? true,
        permisos: {
          create: assignableIds.map((id) => ({
            permiso: { connect: { id } },
          })),
        },
      }),
      include: {
        permisos: {
          include: {
            permiso: true,
          },
        },
      },
    });

    // Mapeamos a tu DTO RolDTO
    return {
      id: created.id,
      nombre: created.nombre,
      descripcion: created.descripcion,
      activo: created.activo,
      permisos: created.permisos.map((rp) => ({
        id: rp.permiso.id,
        nombre: rp.permiso.nombre,
      })),
    };
  } catch (error) {
    console.error("Error al crear el rol:", error);
    return null;
  }
}