"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/authz";
import { falloAlGuardar, type Resultado } from "@/lib/errores-accion";
import { prisma } from "@/lib/prisma";
import { deleteTenantFileFromS3, subirAS3 } from "@/lib/s3";
import { CARPETA_TUTORIALES } from "@/lib/tutoriales";
import { tutorialSchema, type TutorialInput } from "./schema";

function actualizarPantallas() {
  revalidatePath("/tutoriales");
  revalidatePath("/dashboard-admin/tutoriales");
}

const borrar = async (claves: (string | null | undefined)[]) => {
  for (const clave of claves) if (clave) await deleteTenantFileFromS3(clave).catch(() => console.error("Quedó un archivo de tutorial sin usar en S3."));
};

async function guardarImagen(imagen: string) {
  const datos = Buffer.from(imagen.slice(imagen.indexOf(",") + 1), "base64");
  if (datos[0] !== 0xff || datos[1] !== 0xd8) return null;
  const clave = `${CARPETA_TUTORIALES}/${randomUUID()}.jpg`;
  await subirAS3(clave, datos, "image/jpeg");
  return clave;
}

/** Guarda los datos de un tutorial. El video ya se subió antes, por partes. */
export async function guardarTutorial(id: string | null, entrada: TutorialInput): Promise<Resultado> {
  let imagenKey: string | null = null;
  try {
    await requirePermission("gestionar_tenants");
    const { imagen, videoKey, duracion, ...datos } = tutorialSchema.parse(entrada);
    const anterior = id ? await prisma.tutorialVideo.findUnique({ where: { id: String(id) } }) : null;
    if (id && !anterior) return { success: false, error: "Ese tutorial ya no existe. Actualiza la página." };
    if (!anterior && !videoKey) return { success: false, error: "Falta el video." };

    // Sin su imagen, el tutorial igual sirve.
    if (videoKey && imagen) imagenKey = await guardarImagen(imagen).catch(() => null);
    const archivo = videoKey ? { videoKey, imagenKey, duracion } : {};
    if (anterior) await prisma.tutorialVideo.update({ where: { id: anterior.id }, data: { ...datos, ...archivo } });
    else await prisma.tutorialVideo.create({ data: { ...datos, id: randomUUID(), videoKey: videoKey!, imagenKey, duracion } });

    if (anterior && videoKey && videoKey !== anterior.videoKey) await borrar([anterior.videoKey, anterior.imagenKey]);
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    await borrar([imagenKey]);
    return falloAlGuardar(error, { repetido: "Ese video ya está guardado.", general: "No se pudo guardar el tutorial. Intenta de nuevo." });
  }
}

export async function publicarTutorial(id: string, publicado: boolean): Promise<Resultado> {
  try {
    await requirePermission("gestionar_tenants");
    await prisma.tutorialVideo.update({ where: { id: String(id) }, data: { publicado: publicado === true } });
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    return falloAlGuardar(error, { repetido: "", general: "No se pudo cambiar el tutorial. Intenta de nuevo." });
  }
}

export async function eliminarTutorial(id: string): Promise<Resultado> {
  try {
    await requirePermission("gestionar_tenants");
    const { videoKey, imagenKey } = await prisma.tutorialVideo.delete({ where: { id: String(id) } });
    await borrar([videoKey, imagenKey]);
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    return falloAlGuardar(error, { repetido: "", general: "No se pudo eliminar el tutorial. Intenta de nuevo." });
  }
}
