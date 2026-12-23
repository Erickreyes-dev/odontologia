"use client";

import { ChevronsUpDown, X } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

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

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function OdontogramaSelector({ value, onChange, detailValue = [], onDetailChange }: OdontogramaSelectorProps) {
  const firstTooth = detailValue[0]?.toothId ?? value[0] ?? null;
  const [dentition, setDentition] = useState<Dentition>(firstTooth && isTemporary(firstTooth) ? "temporal" : "permanente");
  const [selectedTooth, setSelectedTooth] = useState<number | null>(firstTooth);
  const [treatmentId, setTreatmentId] = useState("caries");
  const [state, setState] = useState<EstadoTratamiento>("bueno");
  const [search, setSearch] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);

  const treatment = TREATMENTS.find((item) => item.id === treatmentId) ?? TREATMENTS[0];
  const treatmentName = treatment.hasStates ? `${treatment.name} (${state === "malo" ? "mal" : "buen"} estado)` : treatment.name;
  const color = treatment.hasStates && state === "malo" ? BAD_STATE_COLOR : treatment.color;

  const groups = useMemo(() => {
    const query = normalize(search.trim());
    const found = TREATMENTS.filter((item) => normalize(`${item.category} ${item.name}`).includes(query));
    return Array.from(new Set(found.map((item) => item.category))).map((category) => ({
      category,
      items: found.filter((item) => item.category === category),
    }));
  }, [search]);

  // Consultas antiguas pueden tener piezas marcadas sin detalle: se conservan hasta que alguien las quite.
  const teethWithoutDetail = value.filter((toothId) => !detailValue.some((entry) => entry.toothId === toothId));

  const commit = (next: OdontogramaEntry[], withoutDetail = teethWithoutDetail) => {
    onDetailChange?.(next);
    onChange(Array.from(new Set([...withoutDetail, ...next.map((entry) => entry.toothId)])).sort((a, b) => a - b));
  };

  const isActive = (entry: OdontogramaEntry, toothId: number, surface: Surface) =>
    entry.toothId === toothId && entry.surface === surface && entry.treatmentId === treatment.id && entry.treatmentName === treatmentName;

  /** Marca, reemplaza o, si ya estaba igual, quita. */
  const toggle = (toothId: number, surface: Surface) => {
    const exists = detailValue.some((entry) => isActive(entry, toothId, surface));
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
              treatmentName,
              category: treatment.category,
              color,
              icon: treatment.icon,
              state: treatment.hasStates ? state : undefined,
            },
          ],
    );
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

  const pickTreatment = (id: string) => {
    setTreatmentId(id);
    setPickerOpen(false);
    setSearch("");
  };

  const sorted = [...detailValue].sort((a, b) => a.toothId - b.toothId);
  const selectedEntries = detailValue.filter((entry) => entry.toothId === selectedTooth);
  const total = detailValue.length + teethWithoutDetail.length;

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="space-y-3 border-b p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <DentitionToggle value={dentition} onChange={setDentition} />

          <Popover
            open={pickerOpen}
            onOpenChange={(open) => {
              setPickerOpen(open);
              if (!open) setSearch("");
            }}
          >
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" aria-label={`Tratamiento: ${treatment.name}`} className="h-10 w-full min-w-0 justify-start gap-2 sm:w-80">
                <ColorDot color={color} />
                <span className="truncate">{treatment.name}</span>
                <ChevronsUpDown className="ml-auto size-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="start">
              <div className="border-b p-2">
                <Input
                  autoFocus
                  aria-label="Buscar tratamiento"
                  placeholder="Buscar tratamiento o diagnóstico"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    const first = groups[0]?.items[0];
                    if (first) pickTreatment(first.id);
                  }}
                />
              </div>
              <div className="max-h-80 overflow-y-auto p-1">
                {groups.map((group) => (
                  <div key={group.category} role="group" aria-label={group.category}>
                    <p className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">{group.category}</p>
                    {group.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={item.id === treatmentId}
                        onClick={() => pickTreatment(item.id)}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                          item.id === treatmentId && "bg-accent font-medium",
                        )}
                      >
                        <ColorDot color={item.color} />
                        <span className="min-w-0 truncate">{item.name}</span>
                      </button>
                    ))}
                  </div>
                ))}
                {groups.length === 0 ? <p className="px-2 py-3 text-sm text-muted-foreground">Sin resultados</p> : null}
              </div>
            </PopoverContent>
          </Popover>

          {treatment.hasStates ? (
            <div role="group" aria-label="Estado" className="inline-flex gap-1 rounded-lg bg-muted p-1">
              {(["bueno", "malo"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={state === item}
                  onClick={() => setState(item)}
                  className={cn(
                    "flex h-8 items-center gap-2 rounded-md px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                    state === item ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <ColorDot color={item === "malo" ? BAD_STATE_COLOR : treatment.color} />
                  {item === "bueno" ? "Buen estado" : "Mal estado"}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div role="group" aria-label="Tratamientos frecuentes" className="flex flex-wrap gap-1.5">
          {QUICK_TREATMENTS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={treatmentId === id}
              onClick={() => pickTreatment(id)}
              className={cn(
                "flex h-9 items-center gap-2 rounded-md border px-3 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                treatmentId === id ? "border-foreground font-medium" : "text-muted-foreground hover:border-foreground/40 hover:text-foreground",
              )}
            >
              <ColorDot color={TREATMENTS.find((item) => item.id === id)?.color ?? "#64748b"} />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-slate-50 p-3 dark:bg-slate-900/40 sm:p-5">
        <p className="mb-3 text-sm text-muted-foreground">
          {treatment.wholeTooth ? (
            "Toca una pieza para marcarla completa."
          ) : (
            <>
              <span className="[@media(pointer:coarse)]:hidden">Haz clic en la cara de una pieza para marcarla.</span>
              <span className="hidden [@media(pointer:coarse)]:inline">Toca una pieza y marca la cara en el detalle de abajo.</span>
            </>
          )}{" "}
          Repite para quitar la marca.
        </p>
        <OdontogramaChart
          dentition={dentition}
          entries={detailValue}
          treatedTeeth={value}
          selectedTooth={selectedTooth}
          onToothPress={pressTooth}
          onSurfacePress={pressSurface}
        />
      </div>

      <div className="grid border-t md:grid-cols-[auto_minmax(0,1fr)] md:divide-x">
        <section aria-label="Pieza seleccionada" className="border-b p-4 md:min-w-80 md:border-b-0 md:p-5">
          {selectedTooth ? (
            <>
              <div className="mb-3 flex items-start justify-between gap-4">
                <div>
                  <h4 className="font-semibold">Pieza {selectedTooth}</h4>
                  <p className="text-sm text-muted-foreground">{toothName(selectedTooth)}</p>
                </div>
                {selectedEntries.length ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => commit(detailValue.filter((entry) => entry.toothId !== selectedTooth))}>
                    Limpiar pieza
                  </Button>
                ) : null}
              </div>
              <ToothDetail toothId={selectedTooth} entries={selectedEntries} onSurfacePress={(surface) => pressSurface(selectedTooth, surface)} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Elige una pieza para verla de cerca.</p>
          )}
        </section>

        <section aria-label="Registros de esta consulta" className="min-w-0 p-4 md:p-5">
          <h4 className="mb-2 font-semibold">
            Registros de esta consulta <span className="font-normal tabular-nums text-muted-foreground">{total}</span>
          </h4>
          {total === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay piezas marcadas.</p> : null}
          <ul className="max-h-60 divide-y overflow-y-auto">
            {sorted.map((entry, index) => (
              <li key={`${entry.toothId}-${entry.surface}-${entry.treatmentId}-${index}`} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => showTooth(entry.toothId)}
                  className="flex min-h-10 min-w-0 flex-1 items-center gap-3 rounded text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
                >
                  <span className="w-6 shrink-0 font-semibold tabular-nums">{entry.toothId}</span>
                  <ColorDot color={entry.color} />
                  <span className="min-w-0 py-1.5">
                    {entry.treatmentName}
                    <span className="ml-2 text-muted-foreground">
                      {entry.surface === "FULL" ? "Pieza completa" : surfaceName(entry.toothId, entry.surface)}
                    </span>
                  </span>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Quitar ${entry.treatmentName} de la pieza ${entry.toothId}`}
                  onClick={() => commit(detailValue.filter((item) => item !== entry))}
                >
                  <X className="size-4" />
                </Button>
              </li>
            ))}
            {teethWithoutDetail.map((toothId) => (
              <li key={`sin-detalle-${toothId}`} className="flex items-center gap-2 text-sm">
                <button type="button" onClick={() => showTooth(toothId)} className="flex min-h-10 flex-1 items-center gap-3 text-left">
                  <span className="w-6 shrink-0 font-semibold tabular-nums">{toothId}</span>
                  <span className="text-muted-foreground">Tratada, sin detalle</span>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Quitar la pieza ${toothId}`}
                  onClick={() => commit(detailValue, teethWithoutDetail.filter((item) => item !== toothId))}
                >
                  <X className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
