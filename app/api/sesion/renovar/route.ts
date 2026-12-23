import { NextRequest } from "next/server";
import { renovarSesion } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * La sesión guarda las fechas de la suscripción. Si dice que está vencida, aquí se comprueba contra la base antes
 * de bloquear: la clínica pudo haber pagado, o MediSoftCore ampliado su plan, después de iniciar sesión.
 */
export async function GET(request: NextRequest) {
  const pedida = request.nextUrl.searchParams.get("volver") ?? "";
  const volver = /^\/(?![/\\])/.test(pedida) ? pedida : "/dashboard";

  const sesion = await renovarSesion();
  const destino = !sesion ? "/login" : sesion.SuscripcionActiva ? volver : "/billing?subscription=required";
  return new Response(null, { status: 307, headers: { Location: destino, "Cache-Control": "no-store" } });
}
