import { esDia, sumarDias, sumarMeses } from "@/lib/fecha-clinica";
import * as z from "zod";

/** Cuánto antes del día sale el paciente en la lista para llamarlo. */
export const DIAS_DE_AVISO = 7;

export const PLAZOS: { nombre: string; dia: (desde: string) => string }[] = [
  { nombre: "1 semana", dia: (desde) => sumarDias(desde, 7) },
  { nombre: "15 días", dia: (desde) => sumarDias(desde, 15) },
  { nombre: "1 mes", dia: (desde) => sumarMeses(desde, 1) },
  { nombre: "3 meses", dia: (desde) => sumarMeses(desde, 3) },
  { nombre: "6 meses", dia: (desde) => sumarMeses(desde, 6) },
  { nombre: "1 año", dia: (desde) => sumarMeses(desde, 12) },
];

export const controlSchema = z.object({
  dia: z.string().refine(esDia, "Próximo control: escribe la fecha completa."),
  motivo: z.string().trim().max(255, "Próximo control: el motivo es muy largo.").nullable().optional(),
});

export type ControlPendiente = { id: string; pacienteId: string; paciente: string; telefono: string | null; medico: string; dia: string };
