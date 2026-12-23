import "server-only";

import { headers } from "next/headers";
import { getLocaleFromCookieStore } from "@/lib/i18n/settings";
import type { Locale } from "@/lib/i18n/translations";
import { prisma } from "@/lib/prisma";
import { resolveTenantSlugFromHost } from "@/lib/tenant-host";
import { zonaHorariaDePais } from "@/lib/zona-horaria";

/** Clínica de la dirección que se está visitando. `slug` con `clinica` vacía significa que esa dirección no existe. */
export async function clinicaDelHost() {
  const slug = resolveTenantSlugFromHost((await headers()).get("host"));
  if (!slug) return { slug: null, clinica: null };
  const tenant = await prisma.tenant.findUnique({
    where: { slug },
    select: { nombre: true, logoPath: true, paisCodigo: true, activo: true },
  });
  if (!tenant?.activo) return { slug, clinica: null };
  return {
    slug,
    clinica: {
      nombre: tenant.nombre,
      logo: tenant.logoPath ? `/api/media/${tenant.logoPath}` : null,
      zona: zonaHorariaDePais(tenant.paisCodigo),
    },
  };
}

/** Idioma de `?lang=`, que traen los enlaces de la página en inglés, o el que ya usa la persona. */
export async function idiomaDe(pedido: string | undefined): Promise<Locale> {
  return pedido === "en" || pedido === "es" ? pedido : getLocaleFromCookieStore();
}
