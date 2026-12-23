import "server-only";

import { headers } from "next/headers";

/** Límite de intentos en memoria: frena a quien prueba contraseñas o pide correos sin parar. */
type Cuenta = { usados: number; hasta: number };

const global = globalThis as typeof globalThis & { __intentos?: Map<string, Cuenta> };
const intentos = (global.__intentos ??= new Map());

export type Limite = { clave: string; maximo: number; minutos: number };

function vigente(clave: string): Cuenta | null {
  const cuenta = intentos.get(clave);
  if (!cuenta) return null;
  if (cuenta.hasta > Date.now()) return cuenta;
  intentos.delete(clave);
  return null;
}

/** Minutos que faltan si algún límite ya se alcanzó; 0 si se puede seguir. */
export function minutosDeEspera(limites: Limite[]): number {
  let espera = 0;
  for (const { clave, maximo } of limites) {
    const cuenta = vigente(clave);
    if (cuenta && cuenta.usados >= maximo) espera = Math.max(espera, Math.ceil((cuenta.hasta - Date.now()) / 60_000));
  }
  return espera;
}

export function anotarIntento(limites: Limite[]) {
  if (intentos.size > 20_000) {
    for (const clave of intentos.keys()) vigente(clave);
    if (intentos.size > 20_000) intentos.clear();
  }
  for (const { clave, minutos } of limites) {
    const cuenta = vigente(clave);
    if (cuenta) cuenta.usados += 1;
    else intentos.set(clave, { usados: 1, hasta: Date.now() + minutos * 60_000 });
  }
}

export function olvidarIntentos(limites: Limite[]) {
  for (const { clave } of limites) intentos.delete(clave);
}

/** Borra los intentos de una cuenta desde todos los lugares, por ejemplo al cambiar su contraseña. */
export function olvidarIntentosDeCuenta(clave: string) {
  for (const guardada of intentos.keys()) if (guardada === clave || guardada.startsWith(`${clave}:`)) intentos.delete(guardada);
}

/**
 * Dirección de quien llama, o null si no se conoce. Se usa la que agrega el servidor web (la última), porque
 * las anteriores las escribe el visitante. Una dirección local significa que el servidor web no la envía:
 * contarla juntaría a todo el mundo en el mismo límite.
 */
export async function direccionDelVisitante(): Promise<string | null> {
  const recibidos = await headers();
  const direccion = recibidos.get("x-real-ip")?.trim() || recibidos.get("x-forwarded-for")?.split(",").pop()?.trim();
  if (!direccion || direccion === "::1" || /^(::ffff:)?127\./.test(direccion)) return null;
  return direccion;
}

/** Límite por dirección, cuando se conoce. */
export async function limitePorDireccion(accion: string, maximo: number, minutos: number): Promise<Limite[]> {
  const direccion = await direccionDelVisitante();
  return direccion ? [{ clave: `${accion}:ip:${direccion}`, maximo, minutos }] : [];
}
