import { MAXIMO_VIDEO, PARTE_VIDEO, VIDEO_MUY_GRANDE } from "@/lib/tutoriales";

const RUTA = "/api/tutoriales/subir";
const NO_SUBIO = "No se pudo subir el video. Revisa tu conexión e intenta de nuevo.";

async function pedir(ruta: string, opciones: RequestInit) {
  const respuesta = await fetch(ruta, opciones);
  const datos = await respuesta.json().catch(() => ({}));
  if (respuesta.ok) return datos;
  throw Object.assign(new Error(datos.error ?? NO_SUBIO), { reintentar: respuesta.status >= 500 || respuesta.status === 429 });
}

/** Una parte que falla por la conexión se manda otra vez, sin empezar de cero. */
async function conReintentos<T>(tarea: () => Promise<T>): Promise<T> {
  for (let intento = 1; ; intento++) {
    try {
      return await tarea();
    } catch (error) {
      const definitivo = error instanceof Error && "reintentar" in error && !error.reintentar;
      if (definitivo || intento === 4) throw error;
      await new Promise((listo) => setTimeout(listo, intento * 1500));
    }
  }
}

/** Sube el video por partes y avisa cuánto lleva, de 0 a 100. Devuelve su clave en S3. */
export async function subirVideo(archivo: File, avance: (porcentaje: number) => void): Promise<string> {
  if (archivo.size > MAXIMO_VIDEO) throw new Error(VIDEO_MUY_GRANDE);
  const { clave, subida } = await pedir(RUTA, { method: "POST", body: JSON.stringify({ peso: archivo.size }) });
  const consulta = `clave=${encodeURIComponent(clave)}&subida=${encodeURIComponent(subida)}`;
  try {
    const partes = Math.ceil(archivo.size / PARTE_VIDEO);
    const etags: string[] = [];
    for (let i = 0; i < partes; i++) {
      const parte = archivo.slice(i * PARTE_VIDEO, (i + 1) * PARTE_VIDEO);
      const { etag } = await conReintentos(() => pedir(`${RUTA}?${consulta}&parte=${i + 1}`, { method: "PUT", body: parte }));
      etags.push(etag);
      avance(Math.round(((i + 1) / partes) * 100));
    }
    await pedir(`${RUTA}?${consulta}`, { method: "PATCH", body: JSON.stringify({ etags }) });
    return clave;
  } catch (error) {
    fetch(`${RUTA}?${consulta}`, { method: "DELETE" }).catch(() => {});
    throw error instanceof TypeError ? new Error(NO_SUBIO) : error;
  }
}

/** Duración e imagen de portada, tomadas del mismo archivo. Si el navegador no puede leerlo, el video se sube sin ellas. */
export async function leerVideo(archivo: File): Promise<{ duracion: number | null; imagen: string | null }> {
  const url = URL.createObjectURL(archivo);
  const video = Object.assign(document.createElement("video"), { muted: true, preload: "auto", playsInline: true });
  const esperar = (evento: string) =>
    new Promise<void>((listo, fallo) => {
      const tope = setTimeout(() => fallo(new Error("tiempo")), 10_000);
      video.addEventListener(evento, () => (clearTimeout(tope), listo()), { once: true });
      video.addEventListener("error", () => (clearTimeout(tope), fallo(new Error("lectura"))), { once: true });
    });
  let duracion: number | null = null;
  try {
    const listo = esperar("loadeddata");
    video.src = url;
    await listo;
    duracion = Number.isFinite(video.duration) ? Math.round(video.duration) : null;
    const movido = esperar("seeked");
    video.currentTime = Math.min(2.5, video.duration / 3);
    await movido;
    const lienzo = document.createElement("canvas");
    lienzo.width = 640;
    lienzo.height = Math.round((640 * video.videoHeight) / video.videoWidth);
    lienzo.getContext("2d")?.drawImage(video, 0, 0, lienzo.width, lienzo.height);
    return { duracion, imagen: lienzo.toDataURL("image/jpeg", 0.82) };
  } catch {
    return { duracion, imagen: null };
  } finally {
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}
