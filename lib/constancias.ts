import * as z from "zod";
import { esDia } from "@/lib/fecha-clinica";

export const TIPOS_CONSTANCIA = { reposo: "Reposo", asistencia: "Asistencia", salud: "Buena salud" } as const;
export type TipoConstancia = keyof typeof TIPOS_CONSTANCIA;
export const esTipoConstancia = (valor: unknown): valor is TipoConstancia => typeof valor === "string" && Object.hasOwn(TIPOS_CONSTANCIA, valor);

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Escribe la hora completa.");

/** Cada tipo pide solo lo suyo. */
export const constanciaSchema = z
  .discriminatedUnion("tipo", [
    z.object({
      tipo: z.literal("reposo"),
      motivo: z.string().trim().min(1, "Escribe el motivo de la constancia.").max(2000, "El motivo es muy largo."),
      diasReposo: z.number({ required_error: "Escribe los días de reposo.", invalid_type_error: "Escribe los días de reposo." }).int("Los días de reposo van de 1 a 365.").min(1, "Los días de reposo van de 1 a 365.").max(365, "Los días de reposo van de 1 a 365."),
    }),
    z.object({
      tipo: z.literal("asistencia"),
      motivo: z.string().trim().max(2000, "El texto es muy largo."),
      dia: z.string().refine(esDia, "Escribe el día que vino."),
      horaEntrada: hora,
      horaSalida: hora,
    }),
    z.object({ tipo: z.literal("salud"), motivo: z.string().trim().max(2000, "El texto es muy largo.") }),
  ])
  .superRefine((datos, contexto) => {
    if (datos.tipo === "asistencia" && datos.horaSalida <= datos.horaEntrada) contexto.addIssue({ code: z.ZodIssueCode.custom, path: ["horaSalida"], message: "La hora de salida va después de la de entrada." });
  });
export type DatosConstancia = z.infer<typeof constanciaSchema>;

export type ConstanciaGuardada = {
  id: string;
  /** El día que se hizo. */
  dia: string;
  tipo: TipoConstancia;
  motivo: string;
  diasReposo: number;
  diaVisita: string | null;
  horaEntrada: string | null;
  horaSalida: string | null;
  medico: string;
  profesion: string;
  colegiado: string | null;
};
