import * as z from "zod";
import { esDia } from "@/lib/fecha-clinica";

const dia = z.string().refine((valor) => valor === "" || esDia(valor), "La fecha no es válida");
const dinero = (vacio: string) => z.number({ invalid_type_error: vacio }).min(0, "El precio no puede ser negativo").max(99_999_999, "El precio es demasiado alto");

export const PromocionSchema = z
  .object({
    nombre: z.string().trim().min(1, "Escribe el nombre de la promoción").max(150, "El nombre es muy largo"),
    descripcion: z.string().trim().max(255, "La descripción admite hasta 255 letras"),
    precioPromocional: dinero("Escribe el precio de la promoción"),
    /** Días de la clínica, "2026-12-31". Vacío: sin límite. */
    desde: dia,
    hasta: dia,
    mostrarEnLanding: z.boolean(),
    servicios: z
      .array(
        z.object({
          servicioId: z.string().min(1, "Elige el servicio"),
          cantidad: z.number({ invalid_type_error: "Escribe cuántos" }).int("Usa números enteros").min(1, "Al menos 1").max(100, "Son demasiados"),
          precioAplicado: dinero("Escribe el precio"),
        }),
      )
      .min(1, "Agrega al menos un servicio"),
  })
  .superRefine((datos, ctx) => {
    if (datos.desde && datos.hasta && datos.hasta < datos.desde) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["hasta"], message: "Termina antes de empezar" });
    }
    datos.servicios.forEach((servicio, indice) => {
      if (servicio.servicioId && datos.servicios.findIndex((otro) => otro.servicioId === servicio.servicioId) !== indice) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["servicios", indice, "servicioId"], message: "Ya está en la lista. Aumenta la cantidad." });
      }
    });
  });

export type PromocionDatos = z.infer<typeof PromocionSchema>;
export type PromocionFila = Omit<PromocionDatos, "servicios"> & {
  id: string;
  activo: boolean;
  situacion: "vigente" | "programada" | "vencida";
  precioReferencial: number;
  servicios: (PromocionDatos["servicios"][number] & { nombre: string })[];
};
export type ServicioOpcion = { id: string; nombre: string; precioBase: number };

export const sumarServicios = (servicios: { cantidad: number; precioAplicado: number }[]) =>
  Math.round(servicios.reduce((total, servicio) => total + (servicio.cantidad || 0) * (servicio.precioAplicado || 0), 0) * 100) / 100;
