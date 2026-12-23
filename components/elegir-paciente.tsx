"use client";

import { ChevronsUpDown } from "lucide-react";
import { BuscarPopover } from "@/components/buscar-popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type PacienteOpcion = { id: string; nombre: string; identidad: string };

/** Botón que abre la lista de pacientes con buscador por nombre o identidad. */
export function ElegirPaciente({
  pacientes,
  valor,
  /** Nombre que se muestra si el paciente elegido no está en la lista, por ejemplo porque ya no está activo. */
  respaldo,
  onChange,
}: {
  pacientes: PacienteOpcion[];
  valor: string;
  respaldo?: string;
  onChange: (id: string) => void;
}) {
  const nombre = pacientes.find((paciente) => paciente.id === valor)?.nombre ?? respaldo;
  return (
    <BuscarPopover
      placeholder="Nombre o identidad"
      emptyText="No hay pacientes con ese dato"
      items={pacientes.map((paciente) => ({
        id: paciente.id,
        label: paciente.nombre,
        detail: paciente.identidad,
        keywords: paciente.identidad,
        selected: paciente.id === valor,
      }))}
      onPick={onChange}
      trigger={
        <Button type="button" variant="outline" aria-label={nombre ? `Paciente: ${nombre}` : "Elegir paciente"} className="h-11 w-full justify-between px-3 text-[15px] font-normal">
          <span data-no-auto-translate={nombre ? "true" : undefined} className={cn("truncate", !nombre && "text-muted-foreground")}>
            {nombre ?? "Elegir paciente"}
          </span>
          <ChevronsUpDown className="text-muted-foreground" aria-hidden />
        </Button>
      }
    />
  );
}
