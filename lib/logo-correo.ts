import { getTenantImageFromS3 } from "@/lib/s3";

export type LogoCorreo = { datos: Buffer; ancho: number; alto: number };

/** Tamaño máximo en pantalla. La imagen se guarda al doble para que se vea nítida en el celular. */
const ANCHO = 160;
const ALTO = 64;
const GUARDADOS = 50;

// Cada logo que se sube recibe una ruta nueva, así que lo guardado nunca queda viejo.
const guardados = new Map<string, Promise<LogoCorreo>>();

/** El logo listo para un correo: Gmail y Outlook no muestran SVG ni WEBP, y un archivo de 5 MB no debe ir en cada envío. */
export async function getLogoCorreo(ruta: string | null | undefined): Promise<LogoCorreo | null> {
  if (!ruta) return null;
  let logo = guardados.get(ruta);
  if (!logo) {
    if (guardados.size >= GUARDADOS) guardados.delete(guardados.keys().next().value!);
    logo = getTenantImageFromS3(ruta).then(async (respuesta) => prepararLogo(Buffer.from(await respuesta.arrayBuffer())));
    guardados.set(ruta, logo);
  }
  try {
    return await logo;
  } catch (error) {
    // Un correo sin logo es mejor que un correo que no sale.
    guardados.delete(ruta);
    console.error("No se pudo preparar el logo para el correo:", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function prepararLogo(original: Buffer): Promise<LogoCorreo> {
  const { default: sharp } = await import("sharp");
  const { format, width = 0 } = await sharp(original).metadata();
  const nitidez = format === "svg" && width ? { density: Math.min(2400, Math.max(1, (72 * ANCHO * 4) / width)) } : {};
  const abierto = await sharp(original, nitidez).rotate().png().toBuffer();
  // Solo se recorta el borde vacío: un fondo de color es parte del logo.
  const [r, g, b, opacidad] = await sharp(abierto).ensureAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
  const bordeVacio = opacidad < 10 || Math.min(r, g, b) > 245;
  const sinBordes = bordeVacio ? await sharp(abierto).trim().toBuffer().catch(() => abierto) : abierto;
  const { data, info } = await sharp(sinBordes)
    .resize({ width: ANCHO * 2, height: ALTO * 2, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Un logo blanco sin fondo no se vería sobre el correo, que es blanco: se le pone el color oscuro de la marca.
  let visibles = 0;
  let luz = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 64) continue;
    visibles += 1;
    luz += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  const claroSinFondo = visibles > 0 && visibles < info.width * info.height * 0.95 && luz / visibles > 200;
  const fondo = claroSinFondo ? "#062a38" : "#ffffff";
  const margen = claroSinFondo ? 16 : 0;

  const lista = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .flatten({ background: fondo })
    .extend({ top: margen, bottom: margen, left: margen, right: margen, background: fondo })
    .png({ palette: true })
    .toBuffer({ resolveWithObject: true });
  const escala = Math.min(1, ANCHO / lista.info.width, ALTO / lista.info.height);
  return { datos: lista.data, ancho: Math.round(lista.info.width * escala), alto: Math.round(lista.info.height * escala) };
}
