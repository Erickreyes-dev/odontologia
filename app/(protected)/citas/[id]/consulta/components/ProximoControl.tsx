"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PLAZOS } from "@/lib/controles";
import { esDia, sumarDias, textoDia } from "@/lib/fecha-clinica";

type Control = { dia: string; motivo?: string | null };

/** Cuándo debe volver. Se guarda junto con la consulta. */
export function ProximoControl({ visita, control, onCambio }: { visita: string; control: Control | null; onCambio: (control: Control | null) => void }) {
  const id = useId();
  const poner = (dia: string) => onCambio(dia ? { dia, motivo: control?.motivo ?? "" } : null);

  return (
    <section aria-labelledby={`${id}-titulo`} className="rounded-xl border bg-background p-4">
      <h2 id={`${id}-titulo`} className="text-base font-semibold">Próximo control</h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {PLAZOS.map((plazo) => {
          const dia = plazo.dia(visita);
          const elegido = control?.dia === dia;
          return (
            <Button key={plazo.nombre} type="button" variant="outline" aria-pressed={elegido} className={elegido ? "border-cyan-700 bg-cyan-700/10 text-cyan-900 dark:border-cyan-400 dark:text-cyan-100" : undefined} onClick={() => (elegido ? onCambio(null) : poner(dia))}>
              {plazo.nombre}
            </Button>
          );
        })}
        <div className="flex items-center gap-2">
          <Label htmlFor={`${id}-dia`} className="ml-1 font-normal text-muted-foreground">Otra fecha</Label>
          <Input id={`${id}-dia`} type="date" className="h-9 w-40" min={sumarDias(visita, 1)} value={control?.dia ?? ""} onChange={(evento) => poner(evento.target.value)} />
        </div>
      </div>
      {control ? (
        <div className="mt-3">
          <Label htmlFor={`${id}-motivo`}>Para qué</Label>
          <Input id={`${id}-motivo`} className="mt-1.5 h-10" maxLength={255} autoComplete="off" placeholder="Revisar la presión" value={control.motivo ?? ""} onChange={(evento) => onCambio({ ...control, motivo: evento.target.value })} onKeyDown={(evento) => evento.key === "Enter" && evento.preventDefault()} />
          <p className="mt-2 text-sm text-muted-foreground">
            {esDia(control.dia) ? <>Vuelve el {textoDia(control.dia, "EEEE d 'de' MMMM 'de' yyyy")}. </> : null}
            Si no tiene cita, una semana antes sale en Próximos controles para llamarlo.{" "}
            <button type="button" className="rounded py-1 underline underline-offset-2 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600" onClick={() => onCambio(null)}>Quitar</button>
          </p>
        </div>
      ) : null}
    </section>
  );
}
