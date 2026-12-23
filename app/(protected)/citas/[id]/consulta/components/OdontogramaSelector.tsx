"use client";

import { ChevronDown, X } from "lucide-react";
import { useMemo, useState } from "react";
import { isTemporary, surfaceName, toothName } from "@/components/odontograma/anatomy";
import { ColorDot, DentitionToggle, OdontogramaChart, ToothDetail } from "@/components/odontograma/chart";
import {
  BAD_STATE_COLOR,
  TREATMENTS,
  type Dentition,
  type EstadoTratamiento,
  type OdontogramaEntry,
  type Surface,
} from "@/components/odontograma/treatments";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BuscarPopover } from "@/components/buscar-popover";

interface OdontogramaSelectorProps {
  value: number[];
  onChange: (value: number[]) => void;
  detailValue?: OdontogramaEntry[];
  onDetailChange?: (value: OdontogramaEntry[]) => void;
}

const QUICK_TREATMENTS: [string, string][] = [
  ["caries", "Caries"],
  ["obturacion", "Obturación"],
  ["corona", "Corona"],
  ["rct", "Conducto"],
  ["sellantes", "Sellante"],
  ["extraccion-simple", "Extracción"],
  ["ausencia", "Ausente"],
];

type Treatment = (typeof TREATMENTS)[number];

/** Nombre y color guardados. El estado va dentro del nombre porque así lo leen el perfil y el expediente. */
const describeState = (treatment: Treatment, state: EstadoTratamiento) => ({
  treatmentName: treatment.hasStates ? `${treatment.name} (${state === "malo" ? "mal" : "buen"} estado)` : treatment.name,
  color: treatment.hasStates && state === "malo" ? BAD_STATE_COLOR : treatment.color,
  state: treatment.hasStates ? state : undefined,
});

const chipClass = (active: boolean) =>
  cn(
    "flex h-9 items-center gap-1.5 rounded-md border bg-background px-2.5 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
    active ? "border-foreground font-medium" : "text-muted-foreground hover:border-foreground/40 hover:text-foreground",
  );

export function OdontogramaSelector({ value, onChange, detailValue = [], onDetailChange }: OdontogramaSelectorProps) {
  const firstTooth = detailValue[0]?.toothId ?? value[0] ?? null;
  const [dentition, setDentition] = useState<Dentition>(firstTooth && isTemporary(firstTooth) ? "temporal" : "permanente");
  const [selectedTooth, setSelectedTooth] = useState<number | null>(firstTooth);
  const [treatmentId, setTreatmentId] = useState("caries");
  // Con el dedo las caras del dibujo son muy pequeñas: al tocar una pieza se abre ampliada.
  const [touch, setTouch] = useState(false);

  const treatment = TREATMENTS.find((item) => item.id === treatmentId) ?? TREATMENTS[0];
  const isQuick = QUICK_TREATMENTS.some(([id]) => id === treatmentId);

  const treatmentItems = useMemo(
    () =>
      TREATMENTS.map((item) => ({
        id: item.id,
        label: item.name,
        group: item.category,
        icon: <ColorDot color={item.color} />,
        selected: item.id === treatmentId,
      })),
    [treatmentId],
  );

  // Consultas antiguas pueden tener piezas marcadas sin detalle: se conservan hasta que alguien las quite.
  const teethWithoutDetail = value.filter((toothId) => !detailValue.some((entry) => entry.toothId === toothId));

  const commit = (next: OdontogramaEntry[], withoutDetail = teethWithoutDetail) => {
    onDetailChange?.(next);
    onChange(Array.from(new Set([...withoutDetail, ...next.map((entry) => entry.toothId)])).sort((a, b) => a - b));
  };

  /** Marca, reemplaza o, si ya tenía este tratamiento, quita. */
  const toggle = (toothId: number, surface: Surface) => {
    const exists = detailValue.some(
      (entry) => entry.toothId === toothId && entry.surface === surface && entry.treatmentId === treatment.id,
    );
    const rest = detailValue.filter((entry) => {
      if (entry.toothId !== toothId || entry.surface !== surface) return true;
      // Una cara tiene un solo registro; la pieza completa puede tener varios, por ejemplo conducto y movilidad.
      return surface === "FULL" && entry.treatmentId !== treatment.id;
    });

    commit(
      exists
        ? rest
        : [
            ...rest,
            {
              toothId,
              surface,
              treatmentId: treatment.id,
              category: treatment.category,
              icon: treatment.icon,
              ...describeState(treatment, "bueno"),
            },
          ],
    );
  };

  const changeState = (target: OdontogramaEntry, state: EstadoTratamiento) => {
    const source = TREATMENTS.find((item) => item.id === target.treatmentId);
    if (!source) return;
    commit(detailValue.map((entry) => (entry === target ? { ...entry, ...describeState(source, state) } : entry)));
  };

  const pressTooth = (toothId: number) => {
    setSelectedTooth(toothId);
    if (treatment.wholeTooth) toggle(toothId, "FULL");
  };

  const pressSurface = (toothId: number, surface: Surface) => {
    setSelectedTooth(toothId);
    toggle(toothId, treatment.wholeTooth ? "FULL" : surface);
  };

  const showTooth = (toothId: number) => {
    setDentition(isTemporary(toothId) ? "temporal" : "permanente");
    setSelectedTooth(toothId);
  };

  const sorted = [...detailValue].sort((a, b) => a.toothId - b.toothId);
  const selectedEntries = detailValue.filter((entry) => entry.toothId === selectedTooth);
  const total = detailValue.length + teethWithoutDetail.length;

  return (
    <section aria-labelledby="odontograma-titulo" className="w-full min-w-0 overflow-hidden rounded-xl border bg-background">
      <div className="space-y-3 border-b px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="odontograma-titulo" className="font-semibold">
            ¿Qué piezas trabajaste?
          </h2>
          <DentitionToggle value={dentition} onChange={setDentition} />
        </div>

        <div role="group" aria-label="Tratamiento que vas a marcar" className="flex flex-wrap gap-1.5">
          {QUICK_TREATMENTS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={treatmentId === id} onClick={() => setTreatmentId(id)} className={chipClass(treatmentId === id)}>
              <ColorDot color={TREATMENTS.find((item) => item.id === id)?.color ?? "#64748b"} />
              {label}
            </button>
          ))}
          <BuscarPopover
            items={treatmentItems}
            placeholder="Buscar tratamiento o diagnóstico"
            onPick={setTreatmentId}
            trigger={
              <button type="button" className={cn(chipClass(!isQuick), "max-w-full")}>
                {isQuick ? null : <ColorDot color={treatment.color} />}
                <span className="truncate">{isQuick ? "Más" : treatment.name}</span>
                <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden />
              </button>
            }
          />
        </div>
      </div>

      <div className="bg-slate-50 px-3 py-2 dark:bg-slate-900/40" onPointerDownCapture={(event) => setTouch(event.pointerType === "touch")}>
        <OdontogramaChart
          dentition={dentition}
          entries={detailValue}
          treatedTeeth={value}
          selectedTooth={selectedTooth}
          onToothPress={pressTooth}
          onSurfacePress={pressSurface}
        />
      </div>

      {touch && selectedTooth && !treatment.wholeTooth ? (
        <div className="border-t px-4 py-3">
          <p className="mb-2 text-sm">
            <span className="font-semibold">Pieza {selectedTooth}</span>{" "}
            <span className="text-muted-foreground">{toothName(selectedTooth)}. Toca la cara tratada.</span>
          </p>
          <ToothDetail toothId={selectedTooth} entries={selectedEntries} onSurfacePress={(surface) => pressSurface(selectedTooth, surface)} />
        </div>
      ) : null}

      <div className="border-t px-4" aria-live="polite">
        {total === 0 ? (
          <p className="py-3.5 text-sm text-muted-foreground">
            {treatment.wholeTooth
              ? "Toca una pieza para marcarla completa. Repite para quitar la marca."
              : "Elige el tratamiento y toca la cara de la pieza. Repite para quitar la marca."}
          </p>
        ) : (
          <ul aria-label="Piezas marcadas en esta consulta" className="max-h-44 divide-y overflow-y-auto">
            {sorted.map((entry) => {
              const source = TREATMENTS.find((item) => item.id === entry.treatmentId);
              const state = entry.state ?? "bueno";
              return (
                <li key={`${entry.toothId}-${entry.surface}-${entry.treatmentId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                  <button
                    type="button"
                    onClick={() => showTooth(entry.toothId)}
                    className="flex min-h-9 min-w-0 flex-1 items-center gap-2.5 rounded text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
                  >
                    <span className="w-6 shrink-0 text-base font-semibold tabular-nums">{entry.toothId}</span>
                    <ColorDot color={entry.color} />
                    <span className="min-w-0">
                      <span className="font-medium">{source?.hasStates ? source.name : entry.treatmentName}</span>{" "}
                      <span className="text-muted-foreground">
                        {entry.surface === "FULL" ? "pieza completa" : `cara ${surfaceName(entry.toothId, entry.surface).toLowerCase()}`}
                      </span>
                    </span>
                  </button>
                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    {source?.hasStates ? (
                      <div role="group" aria-label={`Estado de la pieza ${entry.toothId}`} className="inline-flex gap-1 rounded-lg bg-muted p-1">
                        {(["bueno", "malo"] as const).map((item) => (
                          <button
                            key={item}
                            type="button"
                            aria-pressed={state === item}
                            onClick={() => changeState(entry, item)}
                            className={cn(
                              "h-7 rounded-md px-2.5 text-[13px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                              state === item ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {item === "bueno" ? "Buen estado" : "Mal estado"}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Quitar ${entry.treatmentName} de la pieza ${entry.toothId}`}
                      onClick={() => commit(detailValue.filter((item) => item !== entry))}
                    >
                      <X />
                    </Button>
                  </div>
                </li>
              );
            })}
            {teethWithoutDetail.map((toothId) => (
              <li key={`sin-detalle-${toothId}`} className="flex items-center gap-2 py-1.5 text-sm">
                <button type="button" onClick={() => showTooth(toothId)} className="flex min-h-9 flex-1 items-center gap-2.5 text-left">
                  <span className="w-6 shrink-0 text-base font-semibold tabular-nums">{toothId}</span>
                  <span className="text-muted-foreground">Tratada, sin detalle</span>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Quitar la pieza ${toothId}`}
                  onClick={() => commit(detailValue, teethWithoutDetail.filter((item) => item !== toothId))}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
