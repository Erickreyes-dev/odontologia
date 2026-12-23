"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cambiarRecordatorios } from "../actions";

export function Recordatorios({ activos: inicial, puedeEditar }: { activos: boolean; puedeEditar: boolean }) {
  const [activos, setActivos] = useState(inicial);
  const [guardando, setGuardando] = useState(false);

  const cambiar = async (nuevo: boolean) => {
    setActivos(nuevo);
    setGuardando(true);
    try {
      const resultado = await cambiarRecordatorios(nuevo);
      if (!resultado.success) throw new Error(resultado.error);
      toast.success(nuevo ? "Recordatorios activados" : "Recordatorios apagados");
    } catch (error) {
      setActivos(!nuevo);
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el cambio.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className="flex items-start justify-between gap-4 rounded-xl border bg-background p-4 sm:p-6">
      <div className="space-y-1">
        <Label htmlFor="recordatorios" className="text-base font-semibold">Recordatorios de citas por correo</Label>
        <p id="recordatorios-detalle" className="max-w-prose text-sm text-muted-foreground">
          Un día antes de cada cita, el paciente recibe un correo con la fecha, la hora y quién lo atiende. Se envían solos, entre 8 a. m. y 8 p. m., a los pacientes que tienen correo registrado.
        </p>
      </div>
      <Switch id="recordatorios" aria-describedby="recordatorios-detalle" className="mt-1" checked={activos} disabled={!puedeEditar || guardando} onCheckedChange={cambiar} />
    </section>
  );
}
