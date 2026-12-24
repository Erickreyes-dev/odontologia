/* eslint-disable @typescript-eslint/ban-ts-comment */
import { jwtVerify, type JWTPayload } from "jose";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { resolveTenantSlugFromHost } from "@/lib/tenant-host";

type Bucket = { count: number; reset: number };
type RateLimitConfig = { limit: number; windowMs: number };

interface SessionPayload extends JWTPayload {
  Permiso?: string[];
  SubscriptionStatus?: "vigente" | "expirado" | "cancelado";
  TenantActivo?: boolean;
  TrialEndsAt?: string | null;
  FechaExpiracion?: string | null;
  ProximoPago?: string | null;
}

const authSecret = process.env.AUTH_SECRET
  ? new TextEncoder().encode(process.env.AUTH_SECRET)
  : null;

async function getSessionPayload(req: NextRequest): Promise<SessionPayload | null> {
  const token =
    req.cookies.get("session")?.value ??
    req.cookies.get("next-auth.session-token")?.value ??
    req.cookies.get("__Secure-next-auth.session-token")?.value;

  if (!token) return null;

  if (!authSecret) return null;

  try {
    const { payload } = await jwtVerify<SessionPayload>(token, authSecret, { algorithms: ["HS256"] });
    return payload;
  } catch {
    return null;
  }
}

async function getSessionPermissions(req: NextRequest): Promise<string[] | null> {
  const payload = await getSessionPayload(req);
  if (!payload) return null;
  return Array.isArray(payload.Permiso) ? payload.Permiso : [];
}

function resolveSubscriptionStatusFromPayload(payload: SessionPayload | null): "vigente" | "expirado" | "cancelado" | null {
  if (!payload) return null;
  if (payload.TenantActivo === false) return "cancelado";

  const nowMs = Date.now();
  const trialMs = payload.TrialEndsAt ? new Date(payload.TrialEndsAt).getTime() : Number.NaN;
  const expiryInput = payload.FechaExpiracion ?? payload.ProximoPago;
  const expiryMs = expiryInput ? new Date(expiryInput).getTime() : Number.NaN;

  const hasTrial = Number.isFinite(trialMs) && trialMs > nowMs;
  const hasPaidPeriod = Number.isFinite(expiryMs) && expiryMs > nowMs;

  return hasTrial || hasPaidPeriod ? "vigente" : "expirado";
}

const DEFAULT_RATE_LIMIT: RateLimitConfig = { limit: 120, windowMs: 60_000 };

const ROUTE_RATE_LIMITS: Record<string, RateLimitConfig> = {
  "/api/auth": { limit: 20, windowMs: 60_000 },
  // Una pantalla pide 14 portadas y un video grande sube en 100 partes. Cada pedido comprueba la sesión.
  "/api/tutoriales": { limit: 600, windowMs: 60_000 },
  "/api": { limit: 80, windowMs: 60_000 },
  "/dashboard-admin": { limit: 90, windowMs: 60_000 },
  "/tenants": { limit: 80, windowMs: 60_000 },
  "/paquetes": { limit: 80, windowMs: 60_000 },
  "/dashboard": { limit: 120, windowMs: 60_000 },
  "/citas": { limit: 90, windowMs: 60_000 },
  "/pacientes": { limit: 80, windowMs: 60_000 },
  "/medicos": { limit: 80, windowMs: 60_000 },
  "/servicios": { limit: 80, windowMs: 60_000 },
  "/cotizaciones": { limit: 70, windowMs: 60_000 },
  "/planes-tratamiento": { limit: 70, windowMs: 60_000 },
  "/pagos": { limit: 60, windowMs: 60_000 },
  "/ordenes-cobro": { limit: 60, windowMs: 60_000 },
  "/inventario": { limit: 80, windowMs: 60_000 },
  "/consultorios": { limit: 80, windowMs: 60_000 },
  "/seguros": { limit: 80, windowMs: 60_000 },
  "/roles": { limit: 70, windowMs: 60_000 },
  "/permisos": { limit: 70, windowMs: 60_000 },
  "/usuarios": { limit: 70, windowMs: 60_000 },
  "/empleados": { limit: 70, windowMs: 60_000 },
  "/puestos": { limit: 70, windowMs: 60_000 },
  "/profesiones": { limit: 70, windowMs: 60_000 },
  "/protected": { limit: 50, windowMs: 60_000 },
  "/mi-clinica": { limit: 60, windowMs: 60_000 },
};

const rateMap: Map<string, Bucket> =
  // @ts-ignore
  globalThis.__RATE_LIMIT_MAP ?? new Map();
// @ts-ignore
if (!globalThis.__RATE_LIMIT_MAP) globalThis.__RATE_LIMIT_MAP = rateMap;

function getClientIp(req: NextRequest): string {
  const header = req.headers;
  const xff = header.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  const xReal = header.get("x-real-ip");
  if (xReal) return xReal;
  const cf = header.get("cf-connecting-ip");
  if (cf) return cf;
  const vercel = header.get("x-vercel-forwarded-for");
  if (vercel) return vercel.split(",")[0].trim();
  return "unknown";
}

function getRateLimitConfigWithPrefix(pathname: string): { prefix: string; config: RateLimitConfig } {
  const sortedEntries = Object.entries(ROUTE_RATE_LIMITS).sort((a, b) => b[0].length - a[0].length);
  for (const [prefix, config] of sortedEntries) {
    if (pathname.startsWith(prefix)) return { prefix, config };
  }
  return { prefix: "default", config: DEFAULT_RATE_LIMIT };
}

function shouldSkipRateLimit(pathname: string): boolean {
  return (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    pathname.startsWith("/images") ||
    pathname.startsWith("/uploads")
  );
}

function shouldApplyRateLimit(pathname: string): boolean {
  return pathname.startsWith("/api");
}

function isRateLimited(key: string, config: RateLimitConfig) {
  const now = Date.now();
  const current = rateMap.get(key);

  if (!current || current.reset <= now) {
    rateMap.set(key, { count: 1, reset: now + config.windowMs });
    return { limited: false, retryAfter: 0 };
  }

  current.count += 1;

  if (current.count > config.limit) {
    const retryAfterSeconds = Math.ceil((current.reset - now) / 1000);
    return { limited: true, retryAfter: Math.max(retryAfterSeconds, 1) };
  }

  return { limited: false, retryAfter: 0 };
}

function cleanupExpiredEntries(now: number) {
  rateMap.forEach((bucket, key) => {
    if (bucket.reset <= now) rateMap.delete(key);
  });
}

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const tenantSlugFromHost = resolveTenantSlugFromHost(req.headers.get("host"));
  const requestHeaders = new Headers(req.headers);

  if (tenantSlugFromHost) {
    requestHeaders.set("x-tenant-slug", tenantSlugFromHost);
  }
  requestHeaders.set("x-pathname", path);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  if (shouldApplyRateLimit(path) && !shouldSkipRateLimit(path)) {
    const clientIp = getClientIp(req);
    const { prefix, config } = getRateLimitConfigWithPrefix(path);
    const identifier = `${clientIp}:${prefix}`;

    cleanupExpiredEntries(Date.now());

    const { limited, retryAfter } = isRateLimited(identifier, config);
    if (limited) {
      return NextResponse.json(
        {
          error: "Too many requests",
          message: "Has excedido el límite de solicitudes. Intenta nuevamente en unos segundos.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(retryAfter),
            "X-RateLimit-Limit": String(config.limit),
          },
        },
      );
    }
  }

  const sessionCookie =
    req.cookies.get("next-auth.session-token") ??
    req.cookies.get("__Secure-next-auth.session-token") ??
    req.cookies.get("session");

  const protectedPrefixes = [
    "/dashboard",
    "/dashboard-admin",
    "/tenants",
    "/paquetes",
    "/seguros",
    "/pacientes",
    "/medicos",
    "/servicios",
    "/inventario",
    "/consultorios",
    "/citas",
    "/cotizaciones",
    "/planes-tratamiento",
    "/pagos",
    "/ordenes-cobro",
    "/roles",
    "/permisos",
    "/usuarios",
    "/empleados",
    "/puestos",
    "/profesiones",
    "/promociones",
    "/contabilidad",
    "/reporteria",
    "/reservaciones-citas",
    "/mantenimiento",
    "/whatsapp",
    "/profile",
    "/mi-clinica",
    "/ajustes",
    "/tutoriales",
    "/configuracion-inicial",
    "/billing",
    "/suscripcion",
    "/protected",
  ];

  const isProtectedRoute = protectedPrefixes.some((prefix) => path.startsWith(prefix));

  if (isProtectedRoute && !sessionCookie) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("callbackUrl", path + req.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  const subscriptionExemptPrefixes = ["/billing", "/suscripcion", "/dashboard-admin", "/tenants", "/paquetes"];
  const isSubscriptionExemptRoute = subscriptionExemptPrefixes.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );

  if (isProtectedRoute && sessionCookie && !isSubscriptionExemptRoute) {
    const payload = await getSessionPayload(req);
    const status = resolveSubscriptionStatusFromPayload(payload) ?? payload?.SubscriptionStatus;

    if (status && status !== "vigente") {
      // Se comprueba contra la base y, si ya pagó, se renueva la sesión y sigue a donde iba.
      if (req.method === "GET") {
        const renovarUrl = req.nextUrl.clone();
        renovarUrl.pathname = "/api/sesion/renovar";
        renovarUrl.search = "";
        renovarUrl.searchParams.set("volver", path + req.nextUrl.search);
        return NextResponse.redirect(renovarUrl);
      }
      const billingUrl = req.nextUrl.clone();
      billingUrl.pathname = "/billing";
      billingUrl.search = "";
      billingUrl.searchParams.set("subscription", "required");
      return NextResponse.redirect(billingUrl);
    }
  }

  // Primera barrera. La página y cada acción vuelven a comprobarlo contra la base.
  if (path.startsWith("/dashboard-admin")) {
    const permisos = await getSessionPermissions(req);

    if (permisos) {
      const canAccessAdminDashboard =
        permisos.includes("ver_dashboard_admin") && permisos.includes("gestionar_tenants");

      if (!canAccessAdminDashboard) {
        const dashboardUrl = req.nextUrl.clone();
        dashboardUrl.pathname = "/dashboard";
        dashboardUrl.search = "";
        return NextResponse.redirect(dashboardUrl);
      }
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|images|uploads).*)"],
};
