export type PeriodoPlan = "mensual" | "trimestral" | "semestral" | "anual";

type ConPrecios = { precio: unknown; precioTrimestral: unknown; precioSemestral: unknown; precioAnual: unknown };

const MESES: Record<PeriodoPlan, number> = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 };

/** Un período sin precio propio (vacío o en cero) cuesta sus meses por el precio mensual. */
export function precioDelPeriodo(paquete: ConPrecios, periodo: PeriodoPlan): number {
  const mensual = Number(paquete.precio ?? 0);
  const propio = { mensual, trimestral: Number(paquete.precioTrimestral ?? 0), semestral: Number(paquete.precioSemestral ?? 0), anual: Number(paquete.precioAnual ?? 0) }[periodo];
  return propio > 0 ? propio : Math.round(mensual * MESES[periodo] * 100) / 100;
}

export const preciosDePaquete = (paquete: ConPrecios): Record<PeriodoPlan, number> => ({
  mensual: precioDelPeriodo(paquete, "mensual"),
  trimestral: precioDelPeriodo(paquete, "trimestral"),
  semestral: precioDelPeriodo(paquete, "semestral"),
  anual: precioDelPeriodo(paquete, "anual"),
});
