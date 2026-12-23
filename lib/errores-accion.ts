import { ZodError } from "zod";
import { PermissionError } from "@/lib/authz";
import { Prisma } from "@/lib/generated/prisma";

export type Resultado = { success: true } | { success: false; error: string };

/** Convierte lo que falló al guardar en un mensaje que se le puede mostrar a la persona. */
export function falloAlGuardar(error: unknown, textos: { repetido: string; general: string }): { success: false; error: string } {
  if (error instanceof ZodError) return { success: false, error: error.issues[0]?.message ?? textos.general };
  if (error instanceof PermissionError) return { success: false, error: error.message };
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { success: false, error: textos.repetido };
  console.error(textos.general, error);
  return { success: false, error: textos.general };
}
