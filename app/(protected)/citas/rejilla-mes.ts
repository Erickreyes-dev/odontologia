import { sumarDias, sumarMeses, textoDia } from "@/lib/fecha-clinica";

/** Semanas completas, de lunes a domingo, que cubren el mes de ese día. */
export function rejillaMes(dia: string) {
  const primero = `${dia.slice(0, 7)}-01`;
  const antes = Number(textoDia(primero, "i")) - 1;
  const diasMes = Number(textoDia(sumarDias(sumarMeses(primero, 1), -1), "d"));
  return Array.from({ length: Math.ceil((antes + diasMes) / 7) * 7 }, (_, i) => sumarDias(primero, i - antes));
}
