const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

function normalizeRootHost(host: string): string {
  return host.trim().toLowerCase().replace(/^\./, "").replace(/^www\./, "");
}

function getPlatformOrigin(): URL {
  const raw =
    process.env.PLATFORM_PUBLIC_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    "http://localhost:3000";

  return new URL(raw);
}

function getRootHost(origin: URL): string {
  if (process.env.ROOT_DOMAIN) {
    return normalizeRootHost(process.env.ROOT_DOMAIN);
  }

  return normalizeRootHost(origin.hostname);
}

/**
 * Dirección para los enlaces que van por correo. La cabecera de la petición la puede escribir cualquiera, y un
 * enlace de contraseña armado con ella llevaría la clave a un sitio ajeno: solo se acepta el dominio propio.
 */
export function origenConfiable(host: string | null | undefined): string {
  const origin = getPlatformOrigin();
  const rootHost = getRootHost(origin);
  const pedido = host?.split(",")[0].trim().toLowerCase() ?? "";
  const nombre = pedido.split(":")[0];
  const esPropio = nombre === rootHost || nombre.endsWith(`.${rootHost}`);
  return esPropio && /^[a-z0-9.-]+(:\d+)?$/.test(pedido) ? `${origin.protocol}//${pedido}` : origin.origin;
}

export function buildTenantLoginUrl(slug: string): string {
  const origin = getPlatformOrigin();
  const normalizedSlug = slug.trim().toLowerCase();
  const rootHost = getRootHost(origin);

  const host = LOCAL_HOSTS.has(rootHost)
    ? `${normalizedSlug}.${rootHost}`
    : `${normalizedSlug}.${rootHost}`;

  const port = origin.port ? `:${origin.port}` : "";
  return `${origin.protocol}//${host}${port}/login`;
}

export function buildTenantPublicUrl(slug: string): string {
  const origin = getPlatformOrigin();
  const normalizedSlug = slug.trim().toLowerCase();
  const rootHost = getRootHost(origin);
  const host = `${normalizedSlug}.${rootHost}`;
  const port = origin.port ? `:${origin.port}` : "";
  return `${origin.protocol}//${host}${port}`;
}
