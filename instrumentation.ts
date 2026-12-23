/** Next lo llama una vez al arrancar el servidor. Solo en producción: una copia de desarrollo no debe escribir a pacientes. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { programarRecordatorios } = await import("@/lib/recordatorios");
    programarRecordatorios();
  }
}
