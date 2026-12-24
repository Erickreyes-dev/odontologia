/** Next lo llama una vez al arrancar el servidor. Solo en producción: una copia de desarrollo no debe escribir a pacientes. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { programarRecordatorios } = await import("@/lib/recordatorios");
    const { programarRevisionDePagos } = await import("@/lib/pagos-pagadito");
    programarRecordatorios();
    programarRevisionDePagos();
    // Los avisos de vencimiento (lib/avisos-vencimiento.ts) están listos pero apagados: escriben a clientes reales.
  }
}
