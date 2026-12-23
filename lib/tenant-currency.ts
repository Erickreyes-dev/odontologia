import { prisma } from "@/lib/prisma";
import { resolveTenantCurrency } from "@/lib/country-currency";
import type { Prisma } from "@/lib/generated/prisma";

export async function getTenantCurrency(
  tenantId: string | null | undefined,
  db: Pick<Prisma.TransactionClient, "tenant"> = prisma,
) {
  if (!tenantId) return resolveTenantCurrency(null);
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { monedaCodigo: true, paisCodigo: true },
  });

  return resolveTenantCurrency(tenant);
}
