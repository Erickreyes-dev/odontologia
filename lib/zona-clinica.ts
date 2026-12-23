import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";
import { zonaHorariaDePais } from "@/lib/zona-horaria";

/** Zona horaria de la clínica de la sesión. */
export const getZonaClinica = cache(async () => {
  const { tenantId } = await getTenantContext();
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { paisCodigo: true } });
  return zonaHorariaDePais(tenant?.paisCodigo);
});
