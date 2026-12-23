import { DownloadExcelButton } from "@/components/download-excel-button";
import { getSessionPermisos } from "@/auth";

/** Se oculta a quien no tiene el permiso. La ruta lo vuelve a comprobar al descargar. */
export async function ContabilidadExcelButton() {
  const permisos = await getSessionPermisos();
  if (!permisos?.includes("ver_contabilidad")) return null;

  return (
    <DownloadExcelButton
      url="/api/exportar/contabilidad"
      label="Descargar Excel completo"
      description="Todo el historial, sin importar el mes elegido: ingresos, egresos, honorarios, cobros, pagos, cuotas y estado de resultados por mes."
    />
  );
}
