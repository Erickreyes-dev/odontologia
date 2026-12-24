import * as z from "zod";

export const MAXIMO_MEDICAMENTOS = 15;

export const medicamentoSchema = z.object({
  nombre: z.string().trim().min(1, "Escribe el nombre de cada medicamento.").max(200, "El nombre de un medicamento es muy largo."),
  dosis: z.string().trim().min(1, "Escribe cómo se toma cada medicamento.").max(300, "La dosis de un medicamento es muy larga."),
  duracion: z.string().trim().max(80, "La duración es muy larga."),
  cantidad: z.string().trim().max(80, "La cantidad es muy larga."),
});

export const recetaSchema = z.object({
  citaId: z.string().min(1).max(36),
  medicamentos: z.array(medicamentoSchema).min(1, "Agrega al menos un medicamento.").max(MAXIMO_MEDICAMENTOS, `Una receta lleva hasta ${MAXIMO_MEDICAMENTOS} medicamentos.`),
  indicaciones: z.string().trim().max(2000, "Las indicaciones son muy largas."),
});

export type Medicamento = z.infer<typeof medicamentoSchema>;
export type NuevaReceta = z.infer<typeof recetaSchema>;

export type RecetaGuardada = {
  id: string;
  /** Día en la zona de la clínica. */
  dia: string;
  medico: string;
  profesion: string;
  colegiado: string | null;
  medicamentos: Medicamento[];
  indicaciones: string | null;
  anulada: boolean;
};

export const resumenReceta = (receta: RecetaGuardada) => receta.medicamentos.map((medicamento) => medicamento.nombre).join(", ");
