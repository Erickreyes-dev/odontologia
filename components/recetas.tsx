"use client";

import { Button } from "@/components/ui/button";
import { edadTexto, textoDia } from "@/lib/fecha-clinica";
import { resumenReceta, type RecetaGuardada } from "@/lib/recetas";
import type { Membrete } from "@/lib/recetas-datos";
import { toast } from "sonner";

export type PacienteReceta = { nombre: string; identidad: string | null; nacimiento: string | null };

export async function descargar(receta: RecetaGuardada, paciente: PacienteReceta, clinica: Membrete) {
  try {
    const { descargarReceta } = await import("@/lib/pdf/receta-pdf");
    // La edad es la que tenía el día de la receta.
    await descargarReceta(receta, { nombre: paciente.nombre, identidad: paciente.identidad, edad: paciente.nacimiento ? edadTexto(paciente.nacimiento, receta.dia) : null }, clinica);
  } catch {
    toast.error("No se pudo crear el PDF. Descárgalo desde la lista de recetas.");
  }
}

/** Una receta en una lista: qué lleva, quién la hizo y su descarga. */
export function FilaReceta({ receta, paciente, clinica, onAnular }: { receta: RecetaGuardada; paciente: PacienteReceta; clinica: Membrete; onAnular?: () => void }) {
  const dia = textoDia(receta.dia, "d MMM yyyy");
  return (
    <>
      <div className="min-w-0 flex-1 basis-56">
        <p data-no-auto-translate="true" className="line-clamp-2 break-words text-[15px] font-medium">{resumenReceta(receta)}</p>
        <p className="text-sm text-muted-foreground">{dia}, <span data-no-auto-translate="true">{receta.medico}</span></p>
      </div>
      {receta.anulada ? (
        <p className="text-sm font-medium text-muted-foreground">Anulada</p>
      ) : (
        <div className="flex gap-1">
          <Button type="button" variant="ghost" aria-label={`Descargar la receta del ${dia}`} onClick={() => descargar(receta, paciente, clinica)}>Descargar</Button>
          {onAnular ? <Button type="button" variant="ghost" aria-label={`Anular la receta del ${dia}`} onClick={onAnular}>Anular</Button> : null}
        </div>
      )}
    </>
  );
}
