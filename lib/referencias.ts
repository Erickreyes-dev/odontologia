import * as z from "zod";
import type { Diagnostico } from "@/lib/cie10";
import { describirSignos, leerSignos, type SignosVitales } from "@/lib/signos-vitales";

/** Solo sugerencias: el médico puede escribir otra. */
export const ESPECIALIDADES = [
  "Alergología", "Cardiología", "Cirugía general", "Cirugía vascular", "Dermatología", "Emergencia", "Endocrinología", "Fisioterapia y rehabilitación",
  "Gastroenterología", "Geriatría", "Ginecología y obstetricia", "Hematología", "Infectología", "Medicina interna", "Nefrología", "Neumología",
  "Neurocirugía", "Neurología", "Nutrición", "Odontología", "Oftalmología", "Oncología", "Ortopedia y traumatología", "Otorrinolaringología",
  "Pediatría", "Psicología", "Psiquiatría", "Reumatología", "Urología",
];

export const referenciaSchema = z.object({
  citaId: z.string().min(1).max(36),
  especialidad: z.string().trim().min(2, "Escribe a qué especialidad lo envías.").max(120, "El nombre de la especialidad es muy largo."),
  dirigidaA: z.string().trim().max(160, "El nombre del médico u hospital es muy largo."),
  motivo: z.string().trim().min(2, "Escribe por qué lo envías.").max(2000, "El motivo es muy largo."),
  resumen: z.string().trim().max(6000, "El resumen es muy largo."),
  urgente: z.boolean(),
});
export type NuevaReferencia = z.infer<typeof referenciaSchema>;

export type ReferenciaGuardada = {
  id: string;
  citaId: string | null;
  dia: string;
  medico: string;
  profesion: string;
  colegiado: string | null;
  especialidad: string;
  dirigidaA: string | null;
  motivo: string;
  resumen: string | null;
  urgente: boolean;
  anulada: boolean;
};

export type DatosDelCaso = Partial<SignosVitales> & {
  motivoConsulta?: string | null;
  enfermedadActual?: string | null;
  examenFisico?: string | null;
  diagnostico?: string | null;
  notas?: string | null;
  diagnosticos?: Diagnostico[] | null;
};

/** El borrador del resumen, con lo que ya se escribió en la consulta. El médico lo corrige antes de imprimir. */
export function resumirCaso(consulta: DatosDelCaso, alergias: string | null) {
  const signos = describirSignos(leerSignos(consulta as SignosVitales)).map(([nombre, valor]) => `${nombre.toLowerCase().replace("imc", "IMC")} ${valor}`);
  const codigos = consulta.diagnosticos?.map(({ codigo }) => codigo).join(", ");
  const diagnostico = consulta.diagnostico?.trim() || consulta.diagnosticos?.map(({ nombre }) => nombre).join(", ");
  return (
    [
      ["Motivo de la visita", consulta.motivoConsulta],
      ["Enfermedad actual", consulta.enfermedadActual],
      ["Signos vitales", signos.join(", ")],
      ["Examen físico", consulta.examenFisico],
      ["Diagnóstico", diagnostico && codigos ? `${diagnostico} (CIE-10: ${codigos})` : diagnostico],
      ["Tratamiento", consulta.notas],
      ["Alergias", alergias],
    ] as const
  )
    .filter(([, texto]) => texto?.trim())
    .map(([titulo, texto]) => `${titulo}: ${texto!.trim()}`)
    .join("\n");
}

