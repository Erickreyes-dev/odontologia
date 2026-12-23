/**
 * Lo que cada persona puede hacer, leído de la base y guardado unos segundos para no repetir la consulta
 * en cada paso de una misma acción. Se vacía en cuanto cambian usuarios, roles, permisos o clínicas.
 */
const VIGENCIA_MS = 3000;

type Entrada = { vence: number; valor: Promise<unknown> };

const global = globalThis as typeof globalThis & { __accesos?: Map<string, Entrada> };
const accesos = (global.__accesos ??= new Map());

const MODELOS_DE_ACCESO = new Set(["Usuarios", "Rol", "RolPermiso", "Permiso", "Tenant"]);

export function recordarAcceso<T>(clave: string, leer: () => Promise<T>): Promise<T> {
  const ahora = Date.now();
  const guardado = accesos.get(clave);
  if (guardado && guardado.vence > ahora) return guardado.valor as Promise<T>;

  if (accesos.size > 2000) accesos.clear();
  const valor = leer();
  accesos.set(clave, { vence: ahora + VIGENCIA_MS, valor });
  valor.catch(() => accesos.delete(clave));
  return valor;
}

export function olvidarAccesos(modelo?: string) {
  if (!modelo || MODELOS_DE_ACCESO.has(modelo)) accesos.clear();
}
