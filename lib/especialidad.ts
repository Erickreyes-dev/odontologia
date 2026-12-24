import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";

/** Consultorio general es la base de todas las clínicas. Odontología es un módulo que se suma. */
export const tieneOdontologia = cache(async () => {
  const { tenantId } = await getTenantContext();
  const clinica = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { odontologia: true } });
  return clinica?.odontologia ?? true;
});

/** Una clínica dental atiende consulta general si tiene al menos un médico que no es odontólogo. */
export const tieneConsultaGeneral = cache(async () => {
  if (!(await tieneOdontologia())) return true;
  const { tenantId } = await getTenantContext();
  return (await prisma.medico.count({ where: { tenantId, activo: true, odontologia: false } })) > 0;
});
