import { prisma } from "@/lib/prisma";
import { buildTenantPublicUrl } from "@/lib/tenant-url";

export const dynamic = "force-dynamic";

/**
 * Pagadito admite una sola dirección de regreso para todo el comercio. Aquí se busca de qué factura se trata y se
 * lleva a cada quien a su clínica, donde se consulta cómo terminó el pago.
 */
export async function GET(request: Request) {
  const factura = new URL(request.url).searchParams.get("ern") ?? "";
  const invoice = factura
    ? await prisma.tenantInvoice.findFirst({ where: { id: factura, pasarela: "pagadito" }, select: { id: true, numeroFactura: true, tenant: { select: { slug: true } } } })
    : null;
  const destino = !invoice
    ? "/"
    : invoice.numeroFactura?.startsWith("PRE-")
      ? `/registro-clinica?factura=${invoice.id}`
      : `${buildTenantPublicUrl(invoice.tenant.slug)}/billing?factura=${invoice.id}`;
  return new Response(null, { status: 303, headers: { Location: destino, "Cache-Control": "no-store" } });
}
