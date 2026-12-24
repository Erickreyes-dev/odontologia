import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";

/** Consultorio general es la base de todas las clínicas. Odontología es un módulo que se suma. */
export const tieneOdontologia = cache(async () => {
  const { tenantId } = await getTenantContext();
  const clinica = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { odontologia: true } });
  return clinica?.odontologia ?? true;
});
