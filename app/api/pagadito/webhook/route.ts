import { NextResponse } from "next/server";
import { firmaValida } from "@/lib/pagadito";
import { atenderAvisoPagadito } from "@/lib/pagos-pagadito";

export const dynamic = "force-dynamic";

/** Pagadito avisa aquí cada cambio de un pago. Reintenta durante 3 días mientras no reciba una respuesta 200. */
export async function POST(request: Request) {
  const cuerpo = new Uint8Array(await request.arrayBuffer());
  let evento: { id?: unknown; event_type?: unknown; resource?: object };
  try {
    evento = JSON.parse(new TextDecoder().decode(cuerpo));
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (typeof evento?.id !== "string" || !(await firmaValida(request.headers, cuerpo, evento.id))) {
    return NextResponse.json({ ok: false, error: "Firma no válida" }, { status: 401 });
  }
  if (evento.event_type !== "TRANSACTION.STATUS.CHANGE" || !evento.resource) return NextResponse.json({ ok: true });

  try {
    await atenderAvisoPagadito(evento.resource);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("No se pudo atender el aviso de Pagadito:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
