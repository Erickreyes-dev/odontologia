import { z } from "zod";

const dinero = z.number({ message: "Escribe un precio válido." }).min(0, "El precio no puede ser negativo.").max(99_999, "Ese precio es demasiado alto.");
/** Vacío significa "sin descuento": se cobran los meses al precio mensual. */
const descuento = dinero.nullable().transform((precio) => precio || null);

export const paqueteSchema = z.object({
  nombre: z.string().trim().min(3, "Escribe el nombre del paquete.").max(30, "El nombre admite hasta 30 letras."),
  descripcion: z.string().trim().max(255, "La descripción admite hasta 255 letras."),
  precio: dinero,
  precioTrimestral: descuento,
  precioSemestral: descuento,
  precioAnual: descuento,
  maxUsuarios: z.number({ message: "Escribe cuántos usuarios permite." }).int("Escribe cuántos usuarios permite.").min(1, "Debe permitir al menos 1 usuario.").max(10_000),
  trialDias: z.number({ message: "Escribe los días de prueba." }).int("Escribe los días de prueba.").min(0).max(60, "La prueba puede durar hasta 60 días."),
});

export type PaqueteInput = z.input<typeof paqueteSchema>;
