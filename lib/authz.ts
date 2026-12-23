import { getSession } from "@/auth";

export class PermissionError extends Error {
  constructor(message = "No tienes permiso para realizar esta acción.") {
    super(message);
    this.name = "PermissionError";
  }
}

/**
 * Exige que el usuario de la sesión tenga al menos uno de los permisos indicados.
 * Las server actions se pueden invocar directamente con un POST, así que la validación
 * de la página no basta: cada acción que modifica datos debe llamar a este helper.
 */
export async function requirePermission(...permissions: string[]) {
  const session = await getSession();
  if (!session?.TenantId) throw new PermissionError("Sesión inválida o expirada.");

  const granted = session.Permiso ?? [];
  if (!permissions.some((permission) => granted.includes(permission))) {
    throw new PermissionError();
  }

  return session;
}

/** Para las páginas: indica si la sesión tiene al menos uno de los permisos. */
export async function tienePermiso(...permissions: string[]) {
  const session = await getSession();
  return permissions.some((permission) => session?.Permiso?.includes(permission));
}
