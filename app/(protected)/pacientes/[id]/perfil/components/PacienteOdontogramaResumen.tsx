"use client";

import { format } from "date-fns";
import { es } from "date-fns/locale";
import { useMemo, useState } from "react";
import { isTemporary, surfaceName, toothName } from "@/components/odontograma/anatomy";
import { ColorDot, DentitionToggle, OdontogramaChart, ToothDetail } from "@/components/odontograma/chart";
import { glyphOf, type Dentition, type OdontogramaEntry } from "@/components/odontograma/treatments";
import { cn } from "@/lib/utils";

export type OdontogramaHistorialEntry = OdontogramaEntry & { fecha: string };

interface PacienteOdontogramaResumenProps {
  treatedTeeth: number[];
  /** Todos los registros del paciente, del más reciente al más antiguo. */
  odontogramaDetalle?: OdontogramaHistorialEntry[];
}

/** Estado actual: en cada cara manda el registro más reciente. El historial completo se muestra aparte. */
function currentState(history: OdontogramaHistorialEntry[]) {
  const seen = new Set<string>();
  const implants = new Set<number>();

  return history.filter((entry) => {
    const key = `${entry.toothId}-${entry.surface}-${entry.surface === "FULL" ? entry.treatmentId : ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    if (entry.surface !== "FULL") return true;

    const glyph = glyphOf(entry.treatmentId);
    if (glyph === "implant") implants.add(entry.toothId);
    // Un implante posterior ocupa el lugar de la pieza extraída.
    return !(implants.has(entry.toothId) && (glyph === "cross" || glyph === "missing"));
  });
}

export function PacienteOdontogramaResumen({ treatedTeeth, odontogramaDetalle = [] }: PacienteOdontogramaResumenProps) {
  const teeth = useMemo(
    () => Array.from(new Set([...treatedTeeth, ...odontogramaDetalle.map((entry) => entry.toothId)])).sort((a, b) => a - b),
    [treatedTeeth, odontogramaDetalle],
  );
  const firstTooth = odontogramaDetalle[0]?.toothId ?? teeth[0] ?? null;
  const [dentition, setDentition] = useState<Dentition>(firstTooth && isTemporary(firstTooth) ? "temporal" : "permanente");
  const [selectedTooth, setSelectedTooth] = useState<number | null>(firstTooth);
  const current = useMemo(() => currentState(odontogramaDetalle), [odontogramaDetalle]);
  const history = odontogramaDetalle.filter((entry) => entry.toothId === selectedTooth);

  const showTooth = (toothId: number) => {
    setDentition(isTemporary(toothId) ? "temporal" : "permanente");
    setSelectedTooth(toothId);
  };

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b p-3 sm:p-4">
        <DentitionToggle value={dentition} onChange={setDentition} />
        {teeth.length ? (
          <div role="group" aria-label="Piezas con registros" className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-sm text-muted-foreground">Con registros</span>
            {teeth.map((toothId) => (
              <button
                key={toothId}
                type="button"
                aria-pressed={selectedTooth === toothId}
                onClick={() => showTooth(toothId)}
                className={cn(
                  "h-8 min-w-9 rounded-md border px-2 text-sm tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                  selectedTooth === toothId ? "border-foreground font-semibold" : "text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                )}
              >
                {toothId}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Este paciente todavía no tiene piezas registradas.</p>
        )}
      </div>

      <div className="bg-slate-50 p-3 dark:bg-slate-900/40 sm:p-5">
        <OdontogramaChart dentition={dentition} entries={current} treatedTeeth={teeth} selectedTooth={selectedTooth} onToothPress={setSelectedTooth} />
      </div>

      {selectedTooth ? (
        <div className="grid border-t md:grid-cols-[auto_minmax(0,1fr)] md:divide-x">
          <div className="border-b p-4 md:min-w-80 md:border-b-0 md:p-5">
            <h4 className="font-semibold">Pieza {selectedTooth}</h4>
            <p className="mb-3 text-sm text-muted-foreground">{toothName(selectedTooth)}</p>
            <ToothDetail toothId={selectedTooth} entries={current.filter((entry) => entry.toothId === selectedTooth)} />
          </div>
          <div className="min-w-0 p-4 md:p-5">
            <h4 className="mb-2 font-semibold">Historial de la pieza</h4>
            {history.length ? (
              <ul className="max-h-60 divide-y overflow-y-auto text-sm">
                {history.map((entry, index) => (
                  <li key={index} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5">
                    <ColorDot color={entry.color} />
                    <span>{entry.treatmentName}</span>
                    <span className="text-muted-foreground">
                      {entry.surface === "FULL" ? "Pieza completa" : surfaceName(entry.toothId, entry.surface)}
                    </span>
                    <time dateTime={entry.fecha} suppressHydrationWarning className="ml-auto tabular-nums text-muted-foreground">
                      {format(new Date(entry.fecha), "d MMM yyyy", { locale: es })}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                {treatedTeeth.includes(selectedTooth) ? "Pieza tratada, sin detalle guardado." : "Sin registros en esta pieza."}
              </p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
