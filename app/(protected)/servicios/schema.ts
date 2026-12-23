import * as z from "zod";

export const ServicioSchema = z.object({
  nombre: z.string().trim().min(1, "Escribe el nombre del servicio").max(150, "El nombre es muy largo"),
  descripcion: z.string().trim().max(255, "La descripción admite hasta 255 letras"),
  precioBase: z.number({ invalid_type_error: "Escribe el precio" }).min(0, "El precio no puede ser negativo").max(99_999_999, "El precio es demasiado alto"),
  duracionMin: z.number({ invalid_type_error: "Escribe cuántos minutos dura" }).int("Usa minutos completos").min(1, "Escribe cuántos minutos dura").max(1440, "No puede durar más de un día"),
  mostrarEnLanding: z.boolean(),
  mostrarPrecio: z.boolean(),
  requiereLaboratorio: z.boolean(),
  medicos: z.array(
    z.object({
      idEmpleado: z.string().min(1),
      porcentajeHonorario: z.number({ invalid_type_error: "Escribe el porcentaje, o 0" }).min(0, "El porcentaje va de 0 a 100").max(100, "El porcentaje va de 0 a 100"),
    }),
  ),
});

export type ServicioDatos = z.infer<typeof ServicioSchema>;
export type ServicioFila = Omit<ServicioDatos, "medicos"> & {
  id: string;
  activo: boolean;
  medicos: { idEmpleado: string; nombre: string; porcentajeHonorario: number; activo: boolean }[];
};
export type Profesional = { idEmpleado: string; nombre: string };
