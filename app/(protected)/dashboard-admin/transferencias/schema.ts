import { z } from "zod";
import { BANCOS } from "@/lib/bancos";

export const cuentaSchema = z
  .object({
    banco: z.enum(BANCOS, { message: "Elige el banco" }),
    titular: z.string().trim().min(3, "Escribe a nombre de quién está la cuenta").max(120, "El nombre es demasiado largo"),
    numero: z.string().trim().regex(/^[\d -]{6,30}$/, "Escribe el número de cuenta, solo con dígitos"),
    tipo: z.enum(["ahorros", "cheques"]),
    moneda: z.enum(["HNL", "USD"]),
    tasa: z.number().nullable(),
  })
  .refine((cuenta) => cuenta.moneda === "USD" || (cuenta.tasa !== null && cuenta.tasa >= 15 && cuenta.tasa <= 60), {
    message: "Escribe cuántos lempiras cobras por dólar",
    path: ["tasa"],
  });
export type CuentaInput = z.infer<typeof cuentaSchema>;

export const motivoSchema = z.string().trim().min(5, "Escribe el motivo: le llega por correo a la clínica").max(200, "El motivo es demasiado largo");
