import { esDia, sumarDias, sumarMeses } from "@/lib/fecha-clinica";

export const EDADES = ["0 a 17", "18 a 30", "31 a 45", "46 a 60", "61 o más"] as const;

export type Barra = { nombre: string; cantidad: number };
export type Mes = { mes: string; valor: number };
/** Cuántas veces se hizo un servicio, en total y por grupo de edad (mismo orden que EDADES). */
export type ServicioHecho = { nombre: string; total: number; porEdad: number[] };

export type CuotasPaciente = {
  pacienteId: string;
  paciente: string;
  cuotas: number;
  vencidas: number;
  monto: number;
  /** Día en que vence, o venció, la más antigua. */
  proxima: string;
};

export type Rango = { desde: string; hasta: string };

const inicioDeMes = (dia: string) => `${dia.slice(0, 7)}-01`;

export const rangosRapidos = (hoy: string): (Rango & { nombre: string })[] => [
  { nombre: "Este mes", desde: inicioDeMes(hoy), hasta: hoy },
  { nombre: "7 días", desde: sumarDias(hoy, -6), hasta: hoy },
  { nombre: "30 días", desde: sumarDias(hoy, -29), hasta: hoy },
  { nombre: "1 año", desde: sumarDias(sumarMeses(hoy, -12), 1), hasta: hoy },
];

/** Período pedido en la dirección. Sin uno válido, el mes en curso. */
export function leerRango(desde: unknown, hasta: unknown, hoy: string): Rango {
  if (!esDia(desde)) return { desde: inicioDeMes(hoy), hasta: hoy };
  const fin = esDia(hasta) ? hasta : desde;
  return fin < desde ? { desde: fin, hasta: desde } : { desde, hasta: fin };
}
