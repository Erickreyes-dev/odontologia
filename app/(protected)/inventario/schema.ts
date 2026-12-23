import * as z from "zod";
import { esDia } from "@/lib/fecha-clinica";

const cuantos = (vacio: string) => z.number({ invalid_type_error: vacio }).int("Usa números enteros").min(0, "No puede ser negativo").max(1_000_000, "Es demasiado");

const campos = {
  nombre: z.string().trim().min(1, "Escribe el nombre del producto").max(150, "El nombre es muy largo"),
  descripcion: z.string().trim().max(255, "La descripción admite hasta 255 letras"),
  tipo: z.enum(["CONSUMIBLE", "VENTA"]),
  precioVenta: z.number({ invalid_type_error: "Escribe el precio de venta" }).min(0, "El precio no puede ser negativo").max(99_999_999, "El precio es demasiado alto").nullable(),
  unidad: z.string().trim().max(50, "La unidad es muy larga"),
  stockMinimo: cuantos("Escribe un número, o 0"),
  /** Solo cuenta al crear el producto. Después la existencia cambia con `ajustarExistencia`. */
  stock: cuantos("Escribe un número, o 0"),
};

export const ProductoSchema = z.object(campos).superRefine((datos, ctx) => {
  if (datos.tipo === "VENTA" && datos.precioVenta === null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["precioVenta"], message: "Escribe el precio de venta" });
  }
});

export const AjusteSchema = z
  .object({
    tipo: z.enum(["entrada", "salida", "conteo"]),
    cantidad: cuantos("Escribe la cantidad"),
    motivo: z.string().trim().max(200, "El motivo es muy largo"),
  })
  .refine((datos) => datos.tipo === "conteo" || datos.cantidad > 0, { path: ["cantidad"], message: "Escribe al menos 1" });

const dia = z.string().refine(esDia, "Elige la fecha");
export const RecalculoSchema = z
  .object({ desde: dia, hasta: dia, inicial: cuantos("Escribe cuánto había") })
  .refine((datos) => datos.desde <= datos.hasta, { path: ["hasta"], message: "Termina antes de empezar" });

export type ProductoDatos = z.infer<typeof ProductoSchema>;
export type AjusteDatos = z.infer<typeof AjusteSchema>;
export type RecalculoDatos = z.infer<typeof RecalculoSchema>;
export type ProductoFila = ProductoDatos & { id: string; activo: boolean };
export type UsoProducto = { id: string; nombre: string; unidad: string; total: number; consultas: number; servicios: { nombre: string; cantidad: number }[] };
