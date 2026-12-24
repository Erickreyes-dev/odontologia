import * as z from "zod";
import { esDia } from "@/lib/fecha-clinica";

/** Solo nombres para elegir rápido. No dice cuándo toca cada una: eso cambia según el país y el año. */
export const VACUNAS = [
  "BCG (tuberculosis)", "Hepatitis B", "Pentavalente", "Hexavalente", "Polio inyectada (IPV)", "Polio oral (OPV)", "Rotavirus", "Neumococo", "Influenza",
  "SRP (sarampión, rubéola y paperas)", "SR (sarampión y rubéola)", "Varicela", "Hepatitis A", "Fiebre amarilla", "DPT (difteria, tos ferina y tétanos)",
  "Td (tétanos y difteria)", "Tdap (tétanos, difteria y tos ferina)", "VPH (papiloma humano)", "Meningococo", "COVID-19", "Rabia", "Fiebre tifoidea", "Dengue", "Herpes zóster",
];
export const DOSIS = ["Primera", "Segunda", "Tercera", "Primer refuerzo", "Segundo refuerzo", "Única", "Anual"];

export const vacunaSchema = z.object({
  pacienteId: z.string().min(1).max(36),
  nombre: z.string().trim().min(2, "Escribe qué vacuna es.").max(120, "El nombre de la vacuna es muy largo."),
  dosis: z.string().trim().max(60, "El texto de la dosis es muy largo."),
  dia: z.string().refine(esDia, "Escribe el día en que se puso."),
  lote: z.string().trim().max(60, "El lote es muy largo."),
});
export type NuevaVacuna = z.infer<typeof vacunaSchema>;
export type VacunaGuardada = { id: string; nombre: string; dosis: string | null; dia: string; lote: string | null };
