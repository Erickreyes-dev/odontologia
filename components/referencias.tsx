"use client";

import { useState } from "react";
import { toast } from "sonner";
import { anularReferencia } from "@/app/(protected)/referencias/actions";
import type { PacienteReceta } from "@/components/recetas";
import { Button } from "@/components/ui/button";
import { edadTexto, textoDia } from "@/lib/fecha-clinica";
import type { Membrete } from "@/lib/recetas-datos";
import type { ReferenciaGuardada } from "@/lib/referencias";

export async function descargarReferencia(referencia: ReferenciaGuardada, paciente: PacienteReceta, clinica: Membrete) {
  try {
    const { descargarReferenciaPDF } = await import("@/lib/pdf/referencia-pdf");
    await descargarReferenciaPDF(referencia, { nombre: paciente.nombre, identidad: paciente.identidad, edad: paciente.nacimiento ? edadTexto(paciente.nacimiento, referencia.dia) : null }, clinica);
  } catch {
    toast.error("No se pudo crear el PDF. Descárgalo desde la lista de referencias.");
  }
}

type Props = { referencia: ReferenciaGuardada; paciente: PacienteReceta; clinica: Membrete; onAnulada?: (referencia: ReferenciaGuardada) => void };

/** Una referencia en una lista. Con `onAnulada`, también se puede anular. */
export function FilaReferencia({ referencia, paciente, clinica, onAnulada }: Props) {
  const [ocupado, setOcupado] = useState(false);
  const dia = textoDia(referencia.dia, "d MMM yyyy");

  const anular = async () => {
    if (!window.confirm("¿Anular esta referencia? Queda en el historial como anulada y ya no se puede descargar.")) return;
    setOcupado(true);
    try {
      const resultado = await anularReferencia(referencia.id);
      if (!resultado.success) return void toast.error(resultado.error);
      onAnulada?.(resultado.referencia);
      toast.success("Referencia anulada");
    } catch {
      toast.error("No se pudo anular. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <div className="min-w-0 flex-1 basis-64">
        <p data-no-auto-translate="true" className="break-words text-[15px] font-medium">
          {referencia.especialidad}{referencia.dirigidaA ? `, ${referencia.dirigidaA}` : ""}
          {referencia.urgente ? <span className="ml-2 text-sm font-semibold text-red-700 dark:text-red-400">Urgente</span> : null}
        </p>
        <p data-no-auto-translate="true" className="line-clamp-2 break-words text-sm">{referencia.motivo}</p>
        <p className="text-sm text-muted-foreground">{dia}, <span data-no-auto-translate="true">{referencia.medico}</span></p>
      </div>
      {referencia.anulada ? (
        <p className="text-sm font-medium text-muted-foreground">Anulada</p>
      ) : (
        <div className="flex flex-wrap gap-1">
          <Button type="button" variant="ghost" aria-label={`Descargar la referencia del ${dia}`} onClick={() => descargarReferencia(referencia, paciente, clinica)}>Descargar</Button>
          {onAnulada ? <Button type="button" variant="ghost" disabled={ocupado} aria-label={`Anular la referencia del ${dia}`} onClick={anular}>Anular</Button> : null}
        </div>
      )}
    </>
  );
}
