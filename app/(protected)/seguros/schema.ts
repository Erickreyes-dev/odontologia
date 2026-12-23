import * as z from "zod";

export const SeguroSchema = z.object({
  nombre: z.string().trim().min(1, "Escribe el nombre de la aseguradora").max(100, "El nombre es muy largo"),
  descripcion: z.string().trim().max(255, "Las notas admiten hasta 255 letras"),
});

export type SeguroDatos = z.infer<typeof SeguroSchema>;
export type SeguroFila = SeguroDatos & { id: string; activo: boolean; pacientes: number };
/** Lo que necesita la ficha del paciente para elegir su seguro. */
export type Seguro = { id: string; nombre: string };
