import { NextResponse } from "next/server";
import { PermissionError, requirePermission } from "@/lib/authz";
import { leerComprobante } from "@/lib/comprobantes";
import { prisma } from "@/lib/prisma";

/** Comprobante de una transferencia. Solo lo abre quien administra el sitio. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("gestionar_tenants");
    const { id } = await params;
    const factura = await prisma.tenantInvoice.findUnique({ where: { id }, select: { transferenciaComprobante: true } });
    if (!factura?.transferenciaComprobante) return new NextResponse("No encontramos ese comprobante.", { status: 404 });
    const archivo = await leerComprobante(factura.transferenciaComprobante);
    return new NextResponse(archivo.body, {
      headers: {
        // Al guardarlo se comprobó que es una foto o un PDF.
        "Content-Type": archivo.headers.get("content-type") ?? "application/octet-stream",
        "Content-Disposition": `inline; filename="comprobante.${factura.transferenciaComprobante.split(".").pop()}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof PermissionError) return new NextResponse("No tienes permiso para ver este comprobante.", { status: 403 });
    console.error("No se pudo abrir el comprobante:", error instanceof Error ? error.message.slice(0, 200) : "error");
    return new NextResponse("No pudimos abrir el comprobante. Intenta de nuevo.", { status: 502 });
  }
}
