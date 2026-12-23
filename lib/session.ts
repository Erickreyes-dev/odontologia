import "server-only";

import { createHmac } from "crypto";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { cookies } from "next/headers";
import { recordarAcceso } from "@/lib/acceso-cache";
import { esClinicaDelSitio, esPermisoDelSitio } from "@/lib/plataforma";
import { prisma } from "@/lib/prisma";
import { getSessionCookieDomain } from "@/lib/session-cookie";
import { isSubscriptionActive, resolveSubscriptionStatus, type SubscriptionStatus } from "@/lib/subscription-status";

/**
 * Firma y lectura de sesiones. Este archivo NO debe llevar "use server": todo lo que se exporta
 * desde un archivo "use server" se puede invocar desde el navegador, y quien pueda llamar a
 * `encrypt` puede fabricar una sesión de cualquier usuario.
 */

const SESSION_DURATION_MS = 6 * 60 * 60 * 1000;

function getKey() {
  const secret = process.env.AUTH_SECRET;
  // Con una clave vacía jose firma y valida igualmente, así que cualquiera podría crear sesiones.
  if (!secret) throw new Error("AUTH_SECRET no está configurado.");
  return new TextEncoder().encode(secret);
}

export interface UsuarioSesion extends JWTPayload {
  IdUser: string;
  User: string;
  Rol: string;
  IdRol: string;
  IdEmpleado: string | null;
  Permiso: string[];
  DebeCambiar: boolean;
  Puesto: string;
  PuestoId: string;
  TenantId: string;
  TenantSlug: string;
  TenantNombre: string;
  SuscripcionActiva: boolean;
  SubscriptionStatus: SubscriptionStatus;
  TenantActivo: boolean;
  TrialEndsAt?: string | null;
  FechaExpiracion?: string | null;
  ProximoPago?: string | null;
  /** Marca de la contraseña con que se inició la sesión: si cambia, la sesión deja de valer. */
  Huella?: string;
}

export async function encrypt(payload: UsuarioSesion) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("6h")
    .sign(getKey());
}

export async function decrypt(token: string): Promise<UsuarioSesion | null> {
  try {
    const { payload } = await jwtVerify<JWTPayload>(token, getKey(), { algorithms: ["HS256"] });
    return {
      IdUser: payload.IdUser as string,
      User: payload.User as string,
      Rol: payload.Rol as string,
      IdRol: payload.IdRol as string,
      IdEmpleado: (payload.IdEmpleado as string | null) ?? null,
      Permiso: (payload.Permiso as string[]) || [],
      DebeCambiar: payload.DebeCambiar === true || payload.DebeCambiar === "True",
      Puesto: payload.Puesto as string,
      PuestoId: payload.PuestoId as string,
      TenantId: payload.TenantId as string,
      TenantSlug: payload.TenantSlug as string,
      TenantNombre: payload.TenantNombre as string,
      SuscripcionActiva: Boolean(payload.SuscripcionActiva),
      SubscriptionStatus: (payload.SubscriptionStatus as SubscriptionStatus) ?? "expirado",
      TenantActivo: payload.TenantActivo !== false,
      TrialEndsAt: (payload.TrialEndsAt as string | null) ?? null,
      FechaExpiracion: (payload.FechaExpiracion as string | null) ?? null,
      ProximoPago: (payload.ProximoPago as string | null) ?? null,
      Huella: payload.Huella as string | undefined,
      iss: payload.iss as string,
      aud: payload.aud as string,
    };
  } catch (err) {
    const expired = err instanceof Error && err.name === "JWTExpired";
    console.error("Error al decodificar token:", expired ? "Token expirado" : err);
    return null;
  }
}

async function writeSessionCookie(value: string, expires: Date) {
  const domain = getSessionCookieDomain();
  (await cookies()).set("session", value, {
    expires,
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    ...(domain ? { domain } : {}),
  });
}

const huellaDeClave = (contrasena: string) =>
  createHmac("sha256", getKey()).update(contrasena).digest("hex").slice(0, 24);

/**
 * Estado real de la cuenta. Una sesión dura horas: sin esta consulta, desactivar a una persona, quitarle un
 * permiso o cambiar su contraseña no tendría efecto hasta que venciera.
 */
async function leerAcceso(idUsuario: string) {
  const usuario = await prisma.usuarios.findUnique({
    where: { id: idUsuario },
    select: {
      usuario: true,
      activo: true,
      contrasena: true,
      DebeCambiarPassword: true,
      empleado_id: true,
      tenantId: true,
      rol: { select: { id: true, nombre: true, permisos: { select: { permiso: { select: { nombre: true } } } } } },
      tenant: {
        select: { id: true, nombre: true, slug: true, activo: true, trialEndsAt: true, fechaExpiracion: true, proximoPago: true },
      },
    },
  });
  if (!usuario?.activo || !usuario.tenant?.activo) return null;

  const { tenant, rol } = usuario;
  let permisos = rol.permisos.map(({ permiso }) => permiso.nombre);
  if (permisos.some(esPermisoDelSitio) && !(await esClinicaDelSitio(tenant))) {
    permisos = permisos.filter((nombre) => !esPermisoDelSitio(nombre));
  }
  const estado = resolveSubscriptionStatus({
    tenantActivo: tenant.activo,
    trialEndsAt: tenant.trialEndsAt,
    fechaExpiracion: tenant.fechaExpiracion,
    proximoPago: tenant.proximoPago,
  });

  return {
    huella: huellaDeClave(usuario.contrasena),
    datos: {
      User: usuario.usuario,
      Rol: rol.nombre,
      IdRol: rol.id,
      IdEmpleado: usuario.empleado_id,
      Permiso: permisos,
      DebeCambiar: Boolean(usuario.DebeCambiarPassword),
      TenantId: tenant.id,
      TenantSlug: tenant.slug,
      TenantNombre: tenant.nombre,
      TenantActivo: true,
      SubscriptionStatus: estado,
      SuscripcionActiva: isSubscriptionActive(estado),
      TrialEndsAt: tenant.trialEndsAt?.toISOString() ?? null,
      FechaExpiracion: tenant.fechaExpiracion?.toISOString() ?? null,
      ProximoPago: tenant.proximoPago?.toISOString() ?? null,
    },
  };
}

export async function createSession(payload: UsuarioSesion) {
  const acceso = await leerAcceso(payload.IdUser);
  if (!acceso) throw new Error("La cuenta o la clínica está desactivada.");
  payload = { ...payload, ...acceso.datos, Huella: acceso.huella };
  await writeSessionCookie(await encrypt(payload), new Date(Date.now() + SESSION_DURATION_MS));
}

/** Abre la sesión de una persona que ya demostró quién es. Los datos salen siempre de la base. */
export async function iniciarSesionDe(idUsuario: string) {
  const acceso = await leerAcceso(idUsuario);
  if (!acceso) throw new Error("La cuenta o la clínica está desactivada.");
  const sesion: UsuarioSesion = {
    ...acceso.datos,
    IdUser: idUsuario,
    TenantId: acceso.datos.TenantId,
    Puesto: "",
    PuestoId: "",
    Huella: acceso.huella,
    iss: "odontologia-saas",
    aud: "odontologia-clients",
  };
  await writeSessionCookie(await encrypt(sesion), new Date(Date.now() + SESSION_DURATION_MS));
}

export async function clearSession() {
  await writeSessionCookie("", new Date(0));
}

/** Quién dice ser la sesión, sin consultar la base. Solo para anotar quién hizo un cambio, nunca para dar acceso. */
export async function readSessionToken(): Promise<UsuarioSesion | null> {
  const token = (await cookies()).get("session")?.value;
  return token ? decrypt(token) : null;
}

export async function readSession(): Promise<UsuarioSesion | null> {
  const sesion = await readSessionToken();
  if (!sesion?.IdUser) return null;

  const acceso = await recordarAcceso(sesion.IdUser, () => leerAcceso(sesion.IdUser));
  if (!acceso || acceso.datos.TenantId !== sesion.TenantId) return null;
  // Las sesiones abiertas antes de existir la marca no la traen; vencen solas en pocas horas.
  if (sesion.Huella && sesion.Huella !== acceso.huella) return null;
  return { ...sesion, ...acceso.datos };
}

/** Vuelve a escribir la sesión con las fechas y permisos de ahora. Devuelve la sesión, o null si ya no vale. */
export async function renovarSesion(): Promise<UsuarioSesion | null> {
  const sesion = await readSession();
  if (sesion) await createSession(sesion);
  return sesion;
}
