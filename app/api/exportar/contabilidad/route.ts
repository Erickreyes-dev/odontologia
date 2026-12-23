import { responderExcel } from "@/lib/exportar/comun";
import { exportarContabilidad } from "@/lib/exportar/contabilidad";

export const dynamic = "force-dynamic";

export function GET() {
  return responderExcel("ver_contabilidad", exportarContabilidad);
}
