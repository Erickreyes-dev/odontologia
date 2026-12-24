"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { quitarControl } from "../actions";

export function QuitarControl({ id, paciente }: { id: string; paciente: string }) {
  const [ocupado, empezar] = useTransition();
  const quitar = () => {
    if (!window.confirm(`¿Quitar a ${paciente} de esta lista? El control sigue escrito en su consulta.`)) return;
    empezar(async () => {
      const resultado = await quitarControl(id).catch(() => ({ success: false as const, error: "No se pudo quitar. Revisa tu conexión e intenta de nuevo." }));
      if (resultado.success) toast.success("Control quitado de la lista");
      else toast.error(resultado.error);
    });
  };
  return <Button type="button" variant="ghost" disabled={ocupado} aria-label={`Ya no hace falta el control de ${paciente}`} onClick={quitar}>Ya no hace falta</Button>;
}
