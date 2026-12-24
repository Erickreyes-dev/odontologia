"use client";

import { useId, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buscarDiagnosticos, diagnosticoSchema, MAXIMO_DIAGNOSTICOS, type Diagnostico } from "@/lib/cie10";
import { cn } from "@/lib/utils";

type Props = { elegidos: Diagnostico[]; onAgregar: (diagnostico: Diagnostico) => void; onQuitar: (diagnostico: Diagnostico) => void };

/** Busca un diagnóstico por su nombre o su código CIE-10. */
export function DiagnosticosCie({ elegidos, onAgregar, onQuitar }: Props) {
  const id = useId();
  const [busqueda, setBusqueda] = useState("");
  const [codigo, setCodigo] = useState("");
  const [activo, setActivo] = useState(0);
  const [error, setError] = useState("");
  const resultados = useMemo(() => {
    const ya = new Set(elegidos.map((elegido) => elegido.codigo));
    return buscarDiagnosticos(busqueda, 8 + ya.size).filter((diagnostico) => !ya.has(diagnostico.codigo)).slice(0, 8);
  }, [busqueda, elegidos]);
  const buscando = busqueda.trim().length >= 2;

  const limpiar = () => {
    setBusqueda("");
    setCodigo("");
    setActivo(0);
    setError("");
  };
  const agregar = (diagnostico: Diagnostico) => {
    if (elegidos.length >= MAXIMO_DIAGNOSTICOS) return setError(`Una consulta lleva hasta ${MAXIMO_DIAGNOSTICOS} diagnósticos con código.`);
    if (!elegidos.some((elegido) => elegido.codigo === diagnostico.codigo)) onAgregar(diagnostico);
    limpiar();
  };
  const agregarEscrito = () => {
    const revisado = diagnosticoSchema.safeParse({ codigo, nombre: busqueda });
    if (!revisado.success) return setError(revisado.error.issues[0].message);
    agregar(revisado.data);
  };

  return (
    <div className="mt-3">
      {elegidos.length > 0 ? (
        <ul aria-label="Diagnósticos con código" className="mb-2 flex flex-wrap gap-1.5">
          {elegidos.map((diagnostico) => (
            <li key={diagnostico.codigo} className="flex min-w-0 items-center rounded-md bg-cyan-700/10 pl-2.5 text-sm dark:bg-cyan-300/15">
              <span data-no-auto-translate="true" className="min-w-0 break-words py-1"><span className="font-semibold">{diagnostico.codigo}</span> {diagnostico.nombre}</span>
              <button type="button" aria-label={`Quitar ${diagnostico.nombre}`} className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-cyan-700/15 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600" onClick={() => onQuitar(diagnostico)}><X className="size-3.5" aria-hidden /></button>
            </li>
          ))}
        </ul>
      ) : null}
      <Label htmlFor={`${id}-buscar`} className="font-normal text-muted-foreground">Agregar con código CIE-10</Label>
      <div className="relative mt-1.5">
        <Input
          id={`${id}-buscar`}
          role="combobox"
          aria-expanded={buscando && resultados.length > 0}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={buscando && resultados[activo] ? `${id}-${resultados[activo].codigo}` : undefined}
          autoComplete="off"
          placeholder="Nombre o código: hipertensión, diabetes, J02"
          className="h-10"
          value={busqueda}
          onChange={(evento) => {
            setBusqueda(evento.target.value);
            setActivo(0);
            setError("");
          }}
          onKeyDown={(evento) => {
            // Enter enviaría el formulario de la consulta.
            if (evento.key === "Enter") {
              evento.preventDefault();
              if (buscando && resultados[activo]) agregar(resultados[activo]);
            } else if (evento.key === "Escape") limpiar();
            else if (resultados.length > 0 && (evento.key === "ArrowDown" || evento.key === "ArrowUp")) {
              evento.preventDefault();
              setActivo((antes) => (antes + (evento.key === "ArrowDown" ? 1 : resultados.length - 1)) % resultados.length);
            }
          }}
        />
        {buscando && resultados.length > 0 ? (
          <ul id={`${id}-lista`} role="listbox" aria-label="Diagnósticos encontrados" className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg">
            {resultados.map((diagnostico, indice) => (
              <li
                key={diagnostico.codigo}
                id={`${id}-${diagnostico.codigo}`}
                role="option"
                aria-selected={indice === activo}
                className={cn("flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 py-1.5 text-[15px]", indice === activo && "bg-accent")}
                onMouseEnter={() => setActivo(indice)}
                // Antes de que el campo pierda el foco.
                onMouseDown={(evento) => {
                  evento.preventDefault();
                  agregar(diagnostico);
                }}
              >
                <span className="w-12 shrink-0 text-sm tabular-nums text-muted-foreground">{diagnostico.codigo}</span>
                <span data-no-auto-translate="true">{diagnostico.nombre}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {buscando && resultados.length === 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <Label htmlFor={`${id}-codigo`} className="font-normal">No está en la lista. Si sabes su código, escríbelo:</Label>
          <Input id={`${id}-codigo`} className="h-9 w-24 uppercase" maxLength={6} autoComplete="off" placeholder="E11.9" value={codigo} onChange={(evento) => { setCodigo(evento.target.value); setError(""); }} onKeyDown={(evento) => { if (evento.key === "Enter") { evento.preventDefault(); agregarEscrito(); } }} />
          <Button type="button" variant="outline" onClick={agregarEscrito}>Agregar</Button>
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
    </div>
  );
}
