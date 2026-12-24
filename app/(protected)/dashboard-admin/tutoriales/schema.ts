import { z } from "zod";
import { CLAVE_VIDEO, moduloTutorial } from "@/lib/tutoriales";

export const tutorialSchema = z.object({
  modulo: z.string().refine((key) => Boolean(moduloTutorial(key)), "Elige el módulo"),
  titulo: z.string().trim().min(3, "Escribe el título").max(120, "El título es demasiado largo"),
  descripcion: z.string().trim().max(1000, "La descripción es demasiado larga"),
  /** Solo al subir un video nuevo o cambiarlo. */
  videoKey: z.string().regex(CLAVE_VIDEO, "El video no se subió bien. Intenta de nuevo.").nullable(),
  imagen: z.string().startsWith("data:image/jpeg;base64,").max(600_000).nullable(),
  duracion: z.number().int().min(0).max(36_000).nullable(),
});
export type TutorialInput = z.infer<typeof tutorialSchema>;
