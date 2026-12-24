import "server-only";

import { verify, X509Certificate } from "crypto";

/*
 * Conexión con Pagadito (servicio WSPG, por SOAP). La tarjeta se escribe en la página de Pagadito: aquí solo se
 * abre el cobro y se pregunta cómo terminó. PAGADITO_UID y PAGADITO_WSK salen del panel del comercio.
 */
const enVivo = process.env.PAGADITO_MODE?.trim() === "live";
const WSPG =
  enVivo
    ? "https://comercios.pagadito.com/wspg/charges.php"
    : "https://sandbox.pagadito.com/comercios/wspg/charges.php";

/**
 * Sin las claves del comercio, el sitio no ofrece esta forma de pago. El modo de pruebas solo funciona en una
 * computadora local: acepta tarjetas de prueba públicas, y en el sitio real cualquiera activaría un plan gratis.
 */
export const pagaditoActivo = () =>
  Boolean(process.env.PAGADITO_UID && process.env.PAGADITO_WSK) && (enVivo || /^localhost(:\d+)?$/.test(process.env.ROOT_DOMAIN?.trim() ?? ""));

export type EstadoPagadito = "REGISTERED" | "COMPLETED" | "VERIFYING" | "REVOKED" | "FAILED" | "CANCELED" | "EXPIRED";

const esDePagadito = (url: URL) => url.protocol === "https:" && (url.hostname === "pagadito.com" || url.hostname.endsWith(".pagadito.com"));

// Los acentos viajan como código numérico: el servicio declara ISO-8859-1 y así no dependen de la codificación.
const aXml = (texto: string) => Array.from(texto, (letra) => (/[<>&"']/.test(letra) || letra > "~" ? `&#${letra.codePointAt(0)};` : letra)).join("");
const ENTIDADES: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const deXml = (xml: string) =>
  xml.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_, hex, dec, nombre) =>
    nombre ? ENTIDADES[nombre.toLowerCase()] : String.fromCodePoint(parseInt(hex ?? dec, hex ? 16 : 10)),
  );

async function llamar(operacion: string, codigo: string, parametros: Record<string, string>): Promise<unknown> {
  const cuerpo = `<?xml version="1.0" encoding="UTF-8"?><SOAP-ENV:Envelope SOAP-ENV:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/" xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><SOAP-ENV:Body><ns1:${operacion} xmlns:ns1="urn:wspg">${Object.entries(parametros)
    .map(([nombre, valor]) => `<${nombre} xsi:type="xsd:string">${aXml(valor)}</${nombre}>`)
    .join("")}</ns1:${operacion}></SOAP-ENV:Body></SOAP-ENV:Envelope>`;
  const respuesta = await fetch(WSPG, {
    method: "POST",
    headers: { "Content-Type": "text/xml; charset=UTF-8", SOAPAction: `"urn:ws#${operacion}"` },
    body: cuerpo,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const contenido = (await respuesta.text()).match(/<return[^>]*>([\s\S]*?)<\/return>/)?.[1];
  if (!contenido) throw new Error(`Pagadito no respondió a ${operacion} (HTTP ${respuesta.status})`);
  const datos = JSON.parse(deXml(contenido)) as { code?: string; message?: string; value?: unknown };
  if (datos.code !== codigo) throw new Error(`Pagadito rechazó ${operacion}: ${datos.code} ${datos.message ?? ""}`);
  return datos.value;
}

const conectar = async () =>
  String(await llamar("connect", "PG1001", { uid: process.env.PAGADITO_UID!, wsk: process.env.PAGADITO_WSK!, format_return: "json" }));

/** Abre un cobro. `ern` no se puede repetir. El token identifica la transacción y sirve para preguntar cómo terminó. */
export async function abrirCobro(cobro: { ern: string; monto: number; descripcion: string; url: string }): Promise<{ enlace: string; token: string | null }> {
  if (!Number.isFinite(cobro.monto) || cobro.monto <= 0) throw new Error("Monto inválido para abrir el cobro");
  const monto = cobro.monto.toFixed(2);
  const valor = await llamar("exec_trans", "PG1002", {
    token: await conectar(),
    ern: cobro.ern,
    amount: monto,
    details: JSON.stringify([{ quantity: 1, description: cobro.descripcion, price: monto, url_product: cobro.url }]),
    format_return: "json",
    currency: "USD",
  });
  const direccion = String(valor);
  const enlace = new URL(/^https%3A/i.test(direccion) ? decodeURIComponent(direccion) : direccion);
  if (!esDePagadito(enlace)) throw new Error("Pagadito devolvió una dirección de pago desconocida");
  const token = enlace.searchParams.get("token") ?? enlace.href.match(/[\da-f]{32,}/i)?.[0] ?? null;
  if (!token) console.error("Pagadito: la dirección de pago no trae el token; el pago solo se confirmará con el webhook.");
  return { enlace: enlace.href, token };
}

export async function consultarCobro(token: string): Promise<{ estado: EstadoPagadito; referencia: string | null }> {
  const valor = await llamar("get_status", "PG1003", { token: await conectar(), token_trans: token, format_return: "json" });
  const { status, reference } = (typeof valor === "string" ? JSON.parse(valor) : valor) as { status: EstadoPagadito; reference?: string | null };
  return { estado: status, referencia: reference || null };
}

/** El mismo CRC32 que usa Pagadito (crc32 de PHP, en decimal). */
function crc32(datos: Uint8Array): number {
  let crc = ~0;
  for (const byte of datos) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return ~crc >>> 0;
}

const certificados = new Map<string, { pem: string; hasta: number }>();

async function certificado(direccion: string): Promise<string> {
  const url = new URL(direccion);
  // La dirección llega en la petición: solo se descarga de Pagadito.
  if (!esDePagadito(url)) throw new Error("Certificado de un sitio ajeno a Pagadito");
  const guardado = certificados.get(url.href);
  if (guardado && guardado.hasta > Date.now()) return guardado.pem;
  const respuesta = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!respuesta.ok) throw new Error(`No se pudo descargar el certificado de Pagadito (HTTP ${respuesta.status})`);
  const pem = await respuesta.text();
  if (certificados.size > 20) certificados.clear();
  certificados.set(url.href, { pem, hasta: Date.now() + 3_600_000 });
  return pem;
}

/** Comprueba que un aviso lo envió Pagadito. La cadena firmada incluye la clave del comercio, que nadie más conoce. */
export async function firmaValida(cabeceras: Headers, cuerpo: Uint8Array, idEvento: string): Promise<boolean> {
  const de = (nombre: string) => cabeceras.get(`pagadito-${nombre}`) ?? "";
  if (!pagaditoActivo() || !de("signature") || !de("cert-url")) return false;
  const firmado = [de("notification-id"), de("notification-timestamp"), idEvento, crc32(cuerpo), process.env.PAGADITO_WSK].join("|");
  const algoritmo = de("auth-algo").match(/sha-?(1|256|384|512)/i)?.[1] ?? "256";
  try {
    return verify(`sha${algoritmo}`, Buffer.from(firmado), new X509Certificate(await certificado(de("cert-url"))).publicKey, Buffer.from(de("signature"), "base64"));
  } catch (error) {
    console.error("No se pudo comprobar la firma de Pagadito:", error instanceof Error ? error.message : error);
    return false;
  }
}
