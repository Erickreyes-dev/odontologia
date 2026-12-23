import { ZodError } from "zod";

/** Texto para mostrar a la persona. Los errores de la base de datos traen detalles técnicos, así que se cambian por uno general. */
export function mensajeDeError(error: unknown, general: string) {
  if (error instanceof ZodError) return error.errors[0]?.message ?? general;
  if (error instanceof Error && !error.name.startsWith("PrismaClient")) return error.message;
  return general;
}
