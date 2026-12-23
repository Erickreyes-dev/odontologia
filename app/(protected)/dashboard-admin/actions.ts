"use server";

import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/authz";
import { claveTemporal } from "@/lib/clave-temporal";
import { mensajeDeError } from "@/lib/mensaje-error";
import { PLATFORM_PERMISSIONS } from "@/lib/permission-catalog";
import { PERMISOS_DEL_SITIO, ROL_DEL_SITIO } from "@/lib/plataforma";
import { prisma } from "@/lib/prisma";
import { asegurarPermisos } from "@/lib/rol-administrador";
import { buildTenantLoginUrl } from "@/lib/tenant-url";

type Resultado<T = object> = ({ success: true } & T) | { success: false; error: string };

const administradorSchema = z.object({
  usuario: z
    .string()
    .trim()
    .toLowerCase()
    .min(4, "El usuario necesita al menos 4 letras.")
    .max(50)
    .regex(/^[a-z0-9._-]+$/, "En el usuario usa minúsculas, números, punto o guion."),
  correo: z.string().trim().toLowerCase().email("Escribe un correo válido.").max(150),
});

/** Crea una cuenta que administra el sitio completo. La contraseña temporal se devuelve una sola vez. */
export async function crearAdministradorDelSitio(input: { usuario: string; correo: string }): Promise<Resultado<{ usuario: string; clave: string; url: string }>> {
  try {
    const session = await requirePermission("gestionar_tenants");
    const datos = administradorSchema.parse(input);
    if (await prisma.usuarios.count({ where: { tenantId: session.TenantId, usuario: datos.usuario } })) {
      return { success: false, error: "Ya existe una cuenta con ese usuario." };
    }

    const permisoIds = await asegurarPermisos(PLATFORM_PERMISSIONS);
    const rol =
      (await prisma.rol.findFirst({ where: { tenantId: session.TenantId, nombre: ROL_DEL_SITIO, activo: true }, select: { id: true } })) ??
      (await prisma.rol.create({
        data: { id: randomUUID(), tenantId: session.TenantId, nombre: ROL_DEL_SITIO, descripcion: "Administra el sitio y todas las clínicas", activo: true },
        select: { id: true },
      }));
    await prisma.rolPermiso.createMany({
      data: permisoIds.map((permisoId) => ({ id: randomUUID(), rolId: rol.id, permisoId })),
      skipDuplicates: true,
    });

    const clave = claveTemporal();
    await prisma.usuarios.create({
      data: {
        id: randomUUID(),
        tenantId: session.TenantId,
        usuario: datos.usuario,
        correo: datos.correo,
        contrasena: await bcrypt.hash(clave, 10),
        rol_id: rol.id,
        activo: true,
        DebeCambiarPassword: true,
      },
    });

    revalidatePath("/dashboard-admin/accesos");
    return { success: true, usuario: datos.usuario, clave, url: buildTenantLoginUrl(session.TenantSlug) };
  } catch (error) {
    console.error("Error al crear administrador del sitio:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo crear la cuenta. Intenta de nuevo.") };
  }
}

/**
 * En la clínica del sitio desactiva la cuenta. En otra clínica le quita los permisos del sitio a su rol, y esa
 * persona sigue trabajando en su clínica con normalidad.
 */
export async function quitarAccesoDelSitio(usuarioId: string): Promise<Resultado> {
  try {
    const session = await requirePermission("gestionar_tenants");
    if (usuarioId === session.IdUser) return { success: false, error: "No puedes quitarte el acceso a ti mismo." };

    const usuario = await prisma.usuarios.findFirst({
      where: { id: usuarioId, rol: { permisos: { some: { permiso: { nombre: { in: PERMISOS_DEL_SITIO } } } } } },
      select: { id: true, tenantId: true, rol_id: true },
    });
    if (!usuario) return { success: false, error: "Esa cuenta ya no tiene acceso." };

    if (usuario.tenantId === session.TenantId) {
      await prisma.usuarios.update({ where: { id: usuario.id }, data: { activo: false } });
    } else {
      await prisma.rolPermiso.deleteMany({ where: { rolId: usuario.rol_id, permiso: { nombre: { in: PERMISOS_DEL_SITIO } } } });
    }

    revalidatePath("/dashboard-admin");
    revalidatePath("/dashboard-admin/accesos");
    return { success: true };
  } catch (error) {
    console.error("Error al quitar el acceso del sitio:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo quitar el acceso. Intenta de nuevo.") };
  }
}

/** Vuelve a permitir la entrada a una cuenta desactivada de la clínica del sitio. */
export async function devolverAccesoDelSitio(usuarioId: string): Promise<Resultado> {
  try {
    const session = await requirePermission("gestionar_tenants");
    const { count } = await prisma.usuarios.updateMany({ where: { id: usuarioId, tenantId: session.TenantId, activo: false }, data: { activo: true } });
    if (!count) return { success: false, error: "Esa cuenta ya no se puede reactivar." };
    revalidatePath("/dashboard-admin/accesos");
    return { success: true };
  } catch (error) {
    console.error("Error al devolver el acceso del sitio:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo reactivar la cuenta. Intenta de nuevo.") };
  }
}
