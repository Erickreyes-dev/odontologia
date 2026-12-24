import { z } from "zod";
import { esDia } from "@/lib/fecha-clinica";

const periodo = z.enum(["mensual", "trimestral", "semestral", "anual"], { message: "Elige cada cuánto paga." });

export const nuevaClinicaSchema = z.object({
  nombre: z.string().trim().min(3, "Escribe el nombre de la clínica.").max(120),
  slug: z
    .string()
    .trim()
    .min(3, "La dirección web necesita al menos 3 letras.")
    .max(50, "La dirección web admite hasta 50 letras.")
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "En la dirección web usa minúsculas, números y guiones."),
  paisCodigo: z.string().length(2),
  odontologia: z.boolean().default(true),
  paqueteId: z.string().uuid("Elige un paquete."),
  periodoPlan: periodo,
  adminNombre: z.string().trim().min(3, "Escribe el nombre de la persona encargada.").max(120),
  adminCorreo: z.string().trim().toLowerCase().email("Escribe un correo válido.").max(150),
  adminUsuario: z
    .string()
    .trim()
    .min(4, "El usuario necesita al menos 4 letras.")
    .max(50)
    .regex(/^[a-z0-9._-]+$/, "En el usuario usa minúsculas, números, punto o guion."),
});

export const planClinicaSchema = z.object({
  id: z.string().uuid(),
  paqueteId: z.string().uuid("Elige un paquete."),
  periodoPlan: periodo,
  vence: z.string().refine(esDia, "Elige una fecha válida."),
  enPrueba: z.boolean(),
});

export type NuevaClinica = z.infer<typeof nuevaClinicaSchema>;
export type PlanClinica = z.infer<typeof planClinicaSchema>;
