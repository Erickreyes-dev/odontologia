import { getSession } from "@/auth";
import { getTenantCurrency } from "@/lib/tenant-currency";

/** Moneda de la clínica de la sesión, para las pantallas de contabilidad. */
export async function getContabilidadCurrency() {
  const session = await getSession();
  return getTenantCurrency(session?.TenantId);
}
