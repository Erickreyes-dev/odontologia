import "server-only";

import { randomUUID } from "crypto";
import { MAXIMO_COMPROBANTE } from "@/lib/bancos";
import { getTenantFileFromS3, subirAS3 } from "@/lib/s3";

const empieza = (datos: Buffer, ...bytes: number[]) => bytes.every((byte, lugar) => datos[lugar] === byte);

/** El tipo sale del contenido: el nombre y el tipo que manda el navegador los puede escribir cualquiera. */
function tipoReal(datos: Buffer): { tipo: string; extension: string } | null {
  if (empieza(datos, 0xff, 0xd8, 0xff)) return { tipo: "image/jpeg", extension: "jpg" };
  if (empieza(datos, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { tipo: "image/png", extension: "png" };
  if (datos.toString("latin1", 0, 4) === "RIFF" && datos.toString("latin1", 8, 12) === "WEBP") return { tipo: "image/webp", extension: "webp" };
  if (datos.toString("latin1", 0, 5) === "%PDF-") return { tipo: "application/pdf", extension: "pdf" };
  return null;
}

/** Guarda el comprobante en S3. No tiene dirección pública: solo se abre desde la pantalla de revisión. */
export async function guardarComprobante(tenantId: string, archivo: unknown): Promise<{ clave: string } | { error: string }> {
  if (!(archivo instanceof Blob) || archivo.size === 0) return { error: "Adjunta la foto o el PDF del comprobante." };
  if (archivo.size > MAXIMO_COMPROBANTE) return { error: "El comprobante pesa demasiado. El máximo es 5 MB." };
  const datos = Buffer.from(await archivo.arrayBuffer());
  const real = tipoReal(datos);
  if (!real) return { error: "El comprobante debe ser una foto (JPG, PNG o WEBP) o un PDF." };
  const clave = `tenants/${tenantId}/comprobantes/${randomUUID()}.${real.extension}`;
  try {
    await subirAS3(clave, datos, real.tipo);
    return { clave };
  } catch (error) {
    console.error("No se pudo guardar el comprobante:", error instanceof Error ? error.message.slice(0, 200) : "error");
    return { error: "No pudimos guardar tu comprobante. Intenta de nuevo en un momento." };
  }
}

export const leerComprobante = (clave: string) => getTenantFileFromS3(clave);
