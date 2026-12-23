import { toast } from "sonner";
import { getReciboByPagoId } from "../actions";

export type ClinicaRecibo = { nombre: string; correo?: string | null; telefono?: string | null };

export async function descargarRecibo(pagoId: string, clinica: ClinicaRecibo) {
  try {
    const recibo = await getReciboByPagoId(pagoId);
    if (!recibo) {
      toast.error("Este pago no tiene recibo.");
      return;
    }
    // El generador de PDF pesa: se carga solo cuando alguien pide un recibo.
    const { generateReciboPDF } = await import("@/lib/pdf/recibo-pdf");
    generateReciboPDF(recibo, clinica);
  } catch {
    toast.error("No se pudo descargar el recibo. Intenta de nuevo.");
  }
}
