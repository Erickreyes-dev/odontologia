import "server-only";

import { getSession } from "@/auth";
import { prismaSinBitacora as db } from "@/lib/prisma";
import { resolveSubscriptionStatus } from "@/lib/subscription-status";
import { MODULOS_TUTORIAL } from "@/lib/tutoriales";

const orden = new Map(MODULOS_TUTORIAL.map((modulo, indice) => [modulo.key, indice]));

/** Los tutoriales son para quien tiene su suscripción al día. Quien administra el sitio los ve siempre, también los ocultos. */
export async function accesoATutoriales() {
  const session = await getSession();
  if (!session?.TenantId) return null;
  if (session.Permiso?.includes("gestionar_tenants")) return { session, administra: true };
  const clinica = await db.tenant.findUnique({ where: { id: session.TenantId }, select: { activo: true, trialEndsAt: true, fechaExpiracion: true, proximoPago: true } });
  if (!clinica) return null;
  const estado = resolveSubscriptionStatus({ tenantActivo: clinica.activo, trialEndsAt: clinica.trialEndsAt, fechaExpiracion: clinica.fechaExpiracion, proximoPago: clinica.proximoPago });
  return estado === "vigente" ? { session, administra: false } : null;
}

export async function getTutoriales({ ocultos = false } = {}) {
  const videos = await db.tutorialVideo.findMany({ where: ocultos ? {} : { publicado: true }, orderBy: { createAt: "asc" } });
  return videos
    .map(({ id, modulo, titulo, descripcion, duracion, publicado, imagenKey, updateAt }) => ({
      id, modulo, titulo, descripcion: descripcion ?? "", duracion, publicado,
      // La versión cambia con cada edición, para que el navegador no muestre la imagen anterior.
      imagen: imagenKey ? `/api/tutoriales/${id}/imagen?v=${updateAt.getTime()}` : null,
      video: `/api/tutoriales/${id}/video?v=${updateAt.getTime()}`,
    }))
    .sort((a, b) => (orden.get(a.modulo) ?? 99) - (orden.get(b.modulo) ?? 99));
}

export type Tutorial = Awaited<ReturnType<typeof getTutoriales>>[number];
