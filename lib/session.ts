import "server-only";

import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { cookies } from "next/headers";
import { getSessionCookieDomain } from "@/lib/session-cookie";
import type { SubscriptionStatus } from "@/lib/subscription-status";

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

export async function createSession(payload: UsuarioSesion) {
  await writeSessionCookie(await encrypt(payload), new Date(Date.now() + SESSION_DURATION_MS));
}

export async function clearSession() {
  await writeSessionCookie("", new Date(0));
}

export async function readSession(): Promise<UsuarioSesion | null> {
  const token = (await cookies()).get("session")?.value;
  return token ? decrypt(token) : null;
}
