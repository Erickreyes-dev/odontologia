import { z } from "zod";

export const schemaSignIn = z.object({
    tenantSlug: z
        .string({ message: "La clínica es requerida" })
        .max(60, { message: "La clínica no puede exceder 60 caracteres" })
        .transform((value) => value.trim().toLowerCase()),
    usuario: z
        .string({ message: "El nombre de usuario es requerido" })
        .trim()
        .min(1, { message: "Escribe tu correo o tu usuario" })
        .max(150, { message: "Es demasiado largo" }),
    contrasena: z
        .string({ message: "La contraseña es requerida" })
        .min(1, { message: "Escribe tu contraseña" }),
});
export type TSchemaSignIn = z.infer<typeof schemaSignIn>;
