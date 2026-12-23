"use server";

// Todo lo exportado aquí se puede invocar desde el navegador. La firma de sesiones vive en lib/session.ts.
import { Prisma } from '@/lib/generated/prisma';
import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { TSchemaResetPassword, schemaResetPassword } from "./app/(public)/reset-password/schema";
import { schemaSignIn, TSchemaSignIn } from './lib/shemas';
import { prisma } from './lib/prisma';
import { resolveTenantSlugFromHost } from "@/lib/tenant-host";
import { clearSession, createSession, readSession, type UsuarioSesion } from "@/lib/session";
import { isSubscriptionActive, resolveSubscriptionStatus } from "@/lib/subscription-status";
import { anotarIntento, direccionDelVisitante, limitePorDireccion, minutosDeEspera, olvidarIntentos, type Limite } from "@/lib/intentos";

export interface LoginResult {
  success?: string;
  error?: string;
  redirect?: string;
}

function sanitizeInternalRedirectPath(redirect: string | null | undefined): string {
  if (!redirect) return "/dashboard";
  if (!redirect.startsWith("/") || redirect.startsWith("//")) return "/dashboard";
  return redirect;
}

export async function getSession(): Promise<UsuarioSesion | null> {
  return readSession();
}

export async function getSessionPermisos(): Promise<string[] | null> {
  const sess = await readSession();
  return sess?.Permiso || null;
}

export async function signOut() {
  await clearSession();
}

async function resolveTenantSlugForAuth(explicitTenantSlug: string): Promise<string | null> {
  const slugFromInput = explicitTenantSlug.trim().toLowerCase();
  if (slugFromInput) return slugFromInput;

  const requestHeaders = await headers();
  const forwardedSlug = requestHeaders.get("x-tenant-slug")?.trim().toLowerCase();
  if (forwardedSlug) return forwardedSlug;

  const hostSlug = resolveTenantSlugFromHost(requestHeaders.get("host"));
  if (hostSlug) return hostSlug;

  return null;
}

export async function login(credentials: TSchemaSignIn, redirect: string): Promise<LoginResult> {
  const parsed = schemaSignIn.safeParse(credentials);
  if (!parsed.success) return { error: "Datos de acceso inválidos" };

  const { tenantSlug, usuario, contrasena } = parsed.data;
  const tenantSlugResolved = await resolveTenantSlugForAuth(tenantSlug);

  // Con el correo se encuentra la clínica; un nombre de usuario puede repetirse entre clínicas.
  if (!tenantSlugResolved && !usuario.includes("@")) {
    return { error: "Escribe la dirección de tu clínica, o entra con tu correo." };
  }

  const error = await authenticateDB(tenantSlugResolved, usuario, contrasena);
  if (error) return { error };

  return { success: "Login OK", redirect: sanitizeInternalRedirectPath(redirect) };
}

/**
 * Cambio obligatorio de la contraseña temporal. Solo afecta al usuario de la sesión:
 * nunca aceptar del navegador a quién se le cambia la contraseña.
 */
export async function resetPassword(credentials: TSchemaResetPassword): Promise<LoginResult> {
  const parsed = schemaResetPassword.safeParse(credentials);
  if (!parsed.success) return { error: "Error al cambiar la contraseña" };

  const session = await readSession();
  if (!session?.IdUser || !session.TenantId) return { error: "Sesión no válida" };

  try {
    const user = await prisma.usuarios.findFirst({
      where: { id: session.IdUser, tenantId: session.TenantId, activo: true },
      select: { id: true, DebeCambiarPassword: true },
    });
    if (!user) return { error: "Sesión no válida" };
    if (!user.DebeCambiarPassword) {
      return { error: "Para cambiar tu contraseña usa la opción de recuperarla por correo." };
    }

    const updated = await prisma.usuarios.update({
      where: { id: user.id },
      data: { contrasena: await bcrypt.hash(parsed.data.confirmar, 10), DebeCambiarPassword: false },
      include: usuarioWithRolArgs.include,
    });
    await startUserSession(updated);
  } catch (err) {
    console.error("Error en resetPassword:", err);
    return { error: "Error al cambiar la contraseña" };
  }

  return { success: "Contraseña cambiada con éxito" };
}

const usuarioWithRolArgs = Prisma.validator<Prisma.UsuariosDefaultArgs>()({
  include: {
    rol: { include: { permisos: { include: { permiso: true } } } },
    Empleados: { include: { Puesto: true } },
    tenant: true,
  },
});
type UsuarioConRol = Prisma.UsuariosGetPayload<typeof usuarioWithRolArgs>;

// Se compara contra esto cuando el usuario no existe, para que la respuesta tarde lo mismo y no delate qué usuarios hay.
const CLAVE_DE_RELLENO = "$2b$10$j8Tcco1cpDNxCoT6l6T.0OxvOyTir8oU.9.QJHvyPYh/zwh70a1TW";

/**
 * Ocho fallos desde un mismo lugar detienen esa cuenta 15 minutos. El límite por cuenta, sin importar el lugar,
 * es más alto para que nadie pueda dejar fuera a otra persona con unos pocos intentos.
 */
async function limitesDeEntrada(tenantSlug: string, username: string): Promise<{ cuenta: Limite[]; lugar: Limite[] }> {
  const cuenta = `${tenantSlug}:${username.trim().toLowerCase()}`;
  const lugar = await direccionDelVisitante();
  return {
    cuenta: [
      ...(lugar ? [{ clave: `entrar:${cuenta}:${lugar}`, maximo: 8, minutos: 15 }] : []),
      { clave: `entrar:${cuenta}`, maximo: lugar ? 30 : 15, minutos: 15 },
    ],
    lugar: await limitePorDireccion("entrar", 60, 15),
  };
}

/**
 * Valida las credenciales e inicia la sesión. Se puede entrar con el usuario o con el correo.
 * Devuelve el mensaje de error, o null si todo salió bien.
 */
async function authenticateDB(tenantSlug: string | null, identificador: string, password: string): Promise<string | null> {
  const buscado = identificador.trim();
  try {
    const cuentas = await prisma.usuarios.findMany({
      where: {
        activo: true,
        tenant: tenantSlug ? { slug: tenantSlug } : { isNot: null },
        OR: [
          ...(tenantSlug ? [{ usuario: buscado }] : []),
          ...(buscado.includes("@") ? [{ correo: buscado }, { Empleados: { correo: buscado } }] : []),
        ],
      },
      include: usuarioWithRolArgs.include,
      take: 6,
    });

    // El límite se cuenta por cuenta: escribir una vez el usuario y otra el correo no da el doble de intentos.
    const unica = cuentas.length === 1 ? cuentas[0] : null;
    const limites = await limitesDeEntrada(unica?.tenant?.slug ?? tenantSlug ?? "", unica?.usuario ?? buscado);
    const todos = [...limites.cuenta, ...limites.lugar];
    const espera = minutosDeEspera(todos);
    if (espera) return `Demasiados intentos. Espera ${espera} ${espera === 1 ? "minuto" : "minutos"} o recupera tu contraseña.`;

    const validas: UsuarioConRol[] = [];
    for (const cuenta of cuentas) if (await bcrypt.compare(password, cuenta.contrasena)) validas.push(cuenta);
    if (!cuentas.length) await bcrypt.compare(password, CLAVE_DE_RELLENO);

    if (!validas.length) {
      anotarIntento(todos);
      return tenantSlug ? "Clínica, usuario o contraseña inválidos" : "Correo o contraseña inválidos";
    }

    const activas = validas.filter((cuenta) => cuenta.tenant?.activo);
    if (!activas.length) return "Esta clínica está desactivada. Contacta a MediSoftCore.";
    if (activas.length > 1) {
      return tenantSlug
        ? "Ese correo lo usan varias personas de la clínica. Entra con tu usuario."
        : "Ese correo está en más de una clínica. Escribe la dirección de la clínica a la que quieres entrar.";
    }

    olvidarIntentos(limites.cuenta);
    await startUserSession(activas[0]);
    return null;
  } catch (err) {
    console.error("Error en authenticateDB:", err);
    return "No se pudo iniciar sesión";
  }
}

async function startUserSession(user: UsuarioConRol) {
  if (!user.tenant || !user.tenantId) throw new Error("El usuario no pertenece a una clínica");

  const subscriptionStatus = resolveSubscriptionStatus({
    tenantActivo: user.tenant.activo,
    trialEndsAt: user.tenant.trialEndsAt,
    fechaExpiracion: user.tenant.fechaExpiracion,
    proximoPago: user.tenant.proximoPago,
  });

  if (user.tenant.estado !== subscriptionStatus) {
    await prisma.tenant.update({
      where: { id: user.tenant.id },
      data: { estado: subscriptionStatus },
    });
  }

  await createSession({
    IdUser: user.id,
    User: user.usuario,
    Rol: user.rol.nombre,
    IdRol: user.rol_id,
    IdEmpleado: user.empleado_id ?? null,
    Permiso: user.rol.permisos.map((rp) => rp.permiso.nombre),
    DebeCambiar: Boolean(user.DebeCambiarPassword),
    Puesto: user.Empleados?.Puesto?.Nombre ?? "",
    PuestoId: user.Empleados?.puesto_id ?? "",
    TenantId: user.tenantId,
    TenantSlug: user.tenant.slug,
    TenantNombre: user.tenant.nombre,
    SuscripcionActiva: isSubscriptionActive(subscriptionStatus),
    SubscriptionStatus: subscriptionStatus,
    TenantActivo: Boolean(user.tenant.activo),
    TrialEndsAt: user.tenant.trialEndsAt?.toISOString() ?? null,
    FechaExpiracion: user.tenant.fechaExpiracion?.toISOString() ?? null,
    ProximoPago: user.tenant.proximoPago?.toISOString() ?? null,
    iss: "odontologia-saas",
    aud: "odontologia-clients",
  });
}
