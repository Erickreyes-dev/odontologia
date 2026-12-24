import { randomUUID } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { PermissionError, requirePermission } from "@/lib/authz";
import { abrirSubida, cancelarSubida, subirParte, terminarSubida } from "@/lib/s3";
import { CARPETA_TUTORIALES, CLAVE_VIDEO, MAXIMO_VIDEO, PARTE_VIDEO, VIDEO_MUY_GRANDE } from "@/lib/tutoriales";

/**
 * Sube un video a S3 por partes: POST la abre, PUT manda cada parte, PATCH la termina y DELETE la cancela.
 * Así un video grande nunca se carga entero en la memoria del servidor.
 */
const responder = (error: string, status: number) => NextResponse.json({ error }, { status });

const conPermiso = (atender: (request: NextRequest) => Promise<NextResponse>) => async (request: NextRequest) => {
  try {
    await requirePermission("gestionar_tenants");
    return await atender(request);
  } catch (error) {
    if (error instanceof PermissionError) return responder(error.message, 403);
    console.error("Error al subir un tutorial:", error);
    return responder("No se pudo subir el video. Intenta de nuevo.", 500);
  }
};

function datosDeSubida(request: NextRequest) {
  const clave = request.nextUrl.searchParams.get("clave") ?? "";
  const subida = request.nextUrl.searchParams.get("subida") ?? "";
  return CLAVE_VIDEO.test(clave) && subida ? { clave, subida } : null;
}

export const POST = conPermiso(async (request) => {
  const { peso } = await request.json().catch(() => ({}));
  if (!Number.isInteger(peso) || peso <= 0) return responder("Elige un video.", 400);
  if (peso > MAXIMO_VIDEO) return responder(VIDEO_MUY_GRANDE, 413);
  const clave = `${CARPETA_TUTORIALES}/${randomUUID()}.mp4`;
  return NextResponse.json({ clave, subida: await abrirSubida(clave, "video/mp4") });
});

export const PUT = conPermiso(async (request) => {
  const datos = datosDeSubida(request);
  const numero = Number(request.nextUrl.searchParams.get("parte"));
  if (!datos || !Number.isInteger(numero) || numero < 1 || numero > Math.ceil(MAXIMO_VIDEO / PARTE_VIDEO)) return responder("Datos de subida inválidos.", 400);
  if (Number(request.headers.get("content-length")) > PARTE_VIDEO) return responder("La parte pesa demasiado.", 413);
  const parte = Buffer.from(await request.arrayBuffer());
  if (!parte.length || parte.length > PARTE_VIDEO) return responder("La parte pesa demasiado o está vacía.", 400);
  if (numero === 1 && parte.subarray(4, 8).toString("latin1") !== "ftyp") return responder("El archivo no es un video MP4.", 400);
  return NextResponse.json({ etag: await subirParte(datos.clave, datos.subida, numero, parte) });
});

export const PATCH = conPermiso(async (request) => {
  const datos = datosDeSubida(request);
  const { etags } = await request.json().catch(() => ({}));
  if (!datos || !Array.isArray(etags) || !etags.length || !etags.every((etag) => typeof etag === "string" && /^"?[\w-]{8,80}"?$/.test(etag))) return responder("Datos de subida inválidos.", 400);
  await terminarSubida(datos.clave, datos.subida, etags);
  return NextResponse.json({ clave: datos.clave });
});

export const DELETE = conPermiso(async (request) => {
  const datos = datosDeSubida(request);
  if (datos) await cancelarSubida(datos.clave, datos.subida).catch(() => console.error("Quedó una subida de tutorial sin terminar en S3."));
  return NextResponse.json({ ok: true });
});
