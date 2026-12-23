import { responderExcel } from "@/lib/exportar/comun";
import { exportarPacientes } from "@/lib/exportar/pacientes";

export const dynamic = "force-dynamic";

export function GET() {
  return responderExcel("ver_pacientes", exportarPacientes);
}
