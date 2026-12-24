import * as z from "zod";

export const ProfesionalSchema = z.object({
  nombre: z.string().trim().min(1, "Escribe el nombre").max(100, "El nombre es muy largo"),
  apellido: z.string().trim().min(1, "Escribe el apellido").max(100, "El apellido es muy largo"),
  identidad: z.string().trim().min(1, "Escribe el número de identidad").max(50, "El número es muy largo"),
  profesion: z.string().trim().min(1, "Escribe su especialidad").max(100, "La especialidad es muy larga"),
  soyYo: z.boolean(),
});
export type ProfesionalDatos = z.infer<typeof ProfesionalSchema>;

export const ConsultorioSchema = z.object({ nombre: z.string().trim().min(1, "Escribe un nombre para el consultorio").max(50, "El nombre es muy largo") });

export const ServiciosSchema = z
  .array(
    z.object({
      nombre: z.string().trim().min(1, "Escribe el nombre de cada servicio").max(150, "El nombre de un servicio es muy largo"),
      precioBase: z.number({ invalid_type_error: "Escribe el precio de cada servicio elegido" }).min(0, "El precio no puede ser negativo").max(99_999_999, "Un precio es demasiado alto"),
      duracionMin: z.number().int().min(1).max(1440),
    }),
  )
  .min(1, "Elige al menos un servicio")
  .max(30, "Agrega hasta 30 servicios por vez");
export type ServicioInicial = z.infer<typeof ServiciosSchema>[number];
