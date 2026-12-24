import { NextResponse } from "next/server";
import { prismaSinBitacora as db } from "@/lib/prisma";
import { enlaceTemporal } from "@/lib/s3";
import { accesoATutoriales } from "@/lib/tutoriales-datos";

/** Lleva al video o a su imagen con un enlace que vence. El navegador lo pide directo a S3, así puede adelantar sin cargar el servidor. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; archivo: string }> }) {
  const { id, archivo } = await params;
  if (archivo !== "video" && archivo !== "imagen") return new NextResponse("No encontrado", { status: 404 });
  const acceso = await accesoATutoriales();
  if (!acceso) return new NextResponse("Necesitas una suscripción vigente para ver los tutoriales.", { status: 403 });

  const tutorial = await db.tutorialVideo.findFirst({ where: { id, ...(acceso.administra ? {} : { publicado: true }) }, select: { videoKey: true, imagenKey: true } });
  const clave = archivo === "video" ? tutorial?.videoKey : tutorial?.imagenKey;
  if (!clave) return new NextResponse("No encontrado", { status: 404 });
  return NextResponse.redirect(await enlaceTemporal(clave, 3 * 60 * 60), { status: 302, headers: { "Cache-Control": "private, no-store" } });
}
