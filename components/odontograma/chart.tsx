"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";
import { isPatientRight, isUpper, surfaceBoxes, surfaceName, ToothBody, ToothGradients, toothName, toothShape } from "./anatomy";
import styles from "./odontograma.module.css";
import { SURFACES, type Dentition, type OdontogramaEntry, type ToothSurface } from "./treatments";

type Half = "right" | "left";

const HALVES: Record<Dentition, Record<Half, { upper: number[]; lower: number[] }>> = {
  permanente: {
    right: { upper: [18, 17, 16, 15, 14, 13, 12, 11], lower: [48, 47, 46, 45, 44, 43, 42, 41] },
    left: { upper: [21, 22, 23, 24, 25, 26, 27, 28], lower: [31, 32, 33, 34, 35, 36, 37, 38] },
  },
  temporal: {
    right: { upper: [55, 54, 53, 52, 51], lower: [85, 84, 83, 82, 81] },
    left: { upper: [61, 62, 63, 64, 65], lower: [71, 72, 73, 74, 75] },
  },
};

const COLUMNS: Record<Dentition, number[]> = {
  permanente: [44, 44, 44, 34, 34, 34, 34, 38],
  temporal: [44, 44, 34, 34, 38],
};

const GAP = 3;
const HEIGHT = 254;

export const describeEntry = (entry: OdontogramaEntry) =>
  `${entry.surface === "FULL" ? "Pieza completa" : surfaceName(entry.toothId, entry.surface)}: ${entry.treatmentName}`;

const entryKey = (entry: OdontogramaEntry) => `${entry.toothId}-${entry.surface}-${entry.treatmentId}`;

/** Distingue lo que se marca ahora de lo que ya venía guardado, que no debe animarse. */
function useIsNew(entries: OdontogramaEntry[]) {
  const [initial] = useState(() => new Set(entries.map(entryKey)));
  return (entry: OdontogramaEntry) => !initial.has(entryKey(entry));
}

function SurfaceSquare({
  toothId,
  entries,
  onPress,
  isNew,
  large = false,
}: {
  toothId: number;
  entries: OdontogramaEntry[];
  onPress?: (surface: ToothSurface, event: MouseEvent) => void;
  isNew: (entry: OdontogramaEntry) => boolean;
  large?: boolean;
}) {
  const boxes = surfaceBoxes(toothId);

  return SURFACES.map((surface) => {
    const entry = entries.find((item) => item.surface === surface);
    const label = `${surfaceName(toothId, surface)}${entry ? `: ${entry.treatmentName}` : ""}`;
    const asButton = large && onPress;

    return (
      <g
        key={surface}
        className={cn(styles.surface, onPress && !entry && styles.editable, asButton && "cursor-pointer")}
        onClick={onPress ? (event) => onPress(surface, event) : undefined}
        {...(asButton
          ? {
              role: "button",
              tabIndex: 0,
              "aria-label": label,
              "aria-pressed": Boolean(entry),
              onKeyDown: (event: KeyboardEvent) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                onPress(surface, event as unknown as MouseEvent);
              },
            }
          : {})}
      >
        <title>{label}</title>
        <path
          d={boxes[surface].path}
          className="fill-white stroke-slate-500 transition-[fill] dark:fill-slate-800 dark:stroke-slate-400"
          style={entry ? { fill: entry.color } : undefined}
          strokeWidth={large ? 0.5 : 0.9}
          strokeLinejoin="round"
        />
        {entry && isNew(entry) ? <path key={entry.treatmentId} d={boxes[surface].path} fill={entry.color} className={cn("pointer-events-none", styles.pulse)} /> : null}
        {large ? (
          <text
            x={boxes[surface].x}
            y={boxes[surface].y + 1.5}
            textAnchor="middle"
            className={cn("pointer-events-none select-none text-[4.2px] font-semibold", entry ? "fill-white" : "fill-slate-600 dark:fill-slate-300")}
          >
            {surface}
          </text>
        ) : null}
      </g>
    );
  });
}

/** Pieza ampliada, con las caras rotuladas y del tamaño de un dedo. */
export function ToothDetail({
  toothId,
  entries,
  onSurfacePress,
}: {
  toothId: number;
  entries: OdontogramaEntry[];
  onSurfacePress?: (surface: ToothSurface) => void;
}) {
  const gradientId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { width } = toothShape(toothId);
  const upper = isUpper(toothId);
  const isNew = useIsNew(entries);

  return (
    <div className="flex items-center gap-4">
      <svg viewBox={`-3 -2 ${width + 6} 70`} className="h-36 w-auto shrink-0" aria-hidden>
        <ToothGradients id={gradientId} />
        <g transform={upper ? undefined : "translate(0 66) scale(1 -1)"}>
          <ToothBody toothId={toothId} gradientId={gradientId} entries={entries} isNew={isNew} />
        </g>
      </svg>
      <svg viewBox="-1 -1 32 32" className="h-36 w-36 shrink-0" role="group" aria-label={`Caras de la pieza ${toothId}`}>
        <SurfaceSquare toothId={toothId} entries={entries} isNew={isNew} large onPress={onSurfacePress ? (surface) => onSurfacePress(surface) : undefined} />
      </svg>
    </div>
  );
}

export function OdontogramaChart({
  dentition,
  entries,
  treatedTeeth = [],
  selectedTooth,
  onToothPress,
  onSurfacePress,
}: {
  dentition: Dentition;
  entries: OdontogramaEntry[];
  /** Piezas trabajadas aunque no tengan detalle guardado. */
  treatedTeeth?: number[];
  selectedTooth: number | null;
  onToothPress: (toothId: number) => void;
  /** Sin esta función el odontograma es de solo lectura. */
  onSurfacePress?: (toothId: number, surface: ToothSurface) => void;
}) {
  const baseId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rootRef = useRef<HTMLDivElement>(null);
  const isNew = useIsNew(entries);
  const [side, setSide] = useState<Half>(selectedTooth && !isPatientRight(selectedTooth) ? "left" : "right");

  const halves = HALVES[dentition];
  const upperRow = [...halves.right.upper, ...halves.left.upper];
  const lowerRow = [...halves.right.lower, ...halves.left.lower];
  const inView = selectedTooth !== null && (upperRow.includes(selectedTooth) || lowerRow.includes(selectedTooth));
  const [focusTooth, setFocusTooth] = useState<number | null>(null);
  const focusable = [...upperRow, ...lowerRow].find((id) => id === focusTooth) ?? (inView ? selectedTooth : halves[side].upper[0]);

  // Si la pieza se elige desde una lista, en pantallas angostas hay que mostrar su lado.
  useEffect(() => {
    if (selectedTooth === null) return;
    setSide(isPatientRight(selectedTooth) ? "right" : "left");
    setFocusTooth(selectedTooth);
  }, [selectedTooth]);

  const onKeyDown = (event: KeyboardEvent, toothId: number) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onToothPress(toothId);
      return;
    }

    const letter = event.key.toUpperCase() as ToothSurface;
    if (onSurfacePress && !event.ctrlKey && !event.metaKey && !event.altKey && SURFACES.includes(letter)) {
      event.preventDefault();
      onSurfacePress(toothId, letter);
      return;
    }

    const row = isUpper(toothId) ? upperRow : lowerRow;
    const index = row.indexOf(toothId);
    const next = { ArrowRight: row[index + 1], ArrowLeft: row[index - 1], ArrowDown: lowerRow[index], ArrowUp: upperRow[index] }[event.key];
    if (!next) return;

    event.preventDefault();
    // En pantallas angostas el otro lado está oculto: primero se muestra y luego recibe el foco.
    flushSync(() => {
      setFocusTooth(next);
      setSide(isPatientRight(next) ? "right" : "left");
    });
    rootRef.current?.querySelector<SVGGElement>(`[data-tooth="${next}"]`)?.focus();
  };

  const renderTooth = (toothId: number, x: number, columnWidth: number, gradientId: string) => {
    const upper = isUpper(toothId);
    const toothEntries = entries.filter((entry) => entry.toothId === toothId);
    const marked = toothEntries.length > 0 || treatedTeeth.includes(toothId);
    const bodyX = (columnWidth - toothShape(toothId).width) / 2;
    const status = toothEntries.length ? toothEntries.map(describeEntry).join("; ") : marked ? "tratada, sin detalle" : "sin registros";

    return (
      <g
        key={toothId}
        data-tooth={toothId}
        role="button"
        tabIndex={focusable === toothId ? 0 : -1}
        aria-pressed={selectedTooth === toothId}
        aria-label={`Pieza ${toothId}, ${toothName(toothId)}. ${status}`}
        className={styles.tooth}
        transform={`translate(${x} 0)`}
        onClick={() => onToothPress(toothId)}
        onKeyDown={(event) => onKeyDown(event, toothId)}
      >
        <title>{`${toothId} · ${toothName(toothId)}`}</title>
        <rect className={styles.halo} x="1" y={upper ? 1 : 129} width={columnWidth - 2} height="124" rx="6" />
        <g transform={upper ? `translate(${bodyX} 6)` : `translate(${bodyX} 248) scale(1 -1)`}>
          <ToothBody toothId={toothId} gradientId={gradientId} entries={toothEntries} isNew={isNew} />
        </g>
        <g transform={`translate(${(columnWidth - 30) / 2} ${upper ? 76 : 148})`}>
          <SurfaceSquare
            toothId={toothId}
            entries={toothEntries}
            isNew={isNew}
            onPress={
              onSurfacePress
                ? (surface, event) => {
                    // Con el dedo las caras son muy pequeñas: se elige la pieza y se marca en el detalle ampliado.
                    if ((event.nativeEvent as PointerEvent).pointerType === "touch") return;
                    event.stopPropagation();
                    onSurfacePress(toothId, surface);
                  }
                : undefined
            }
          />
        </g>
        <text
          x={columnWidth / 2}
          y={upper ? 120 : 142}
          textAnchor="middle"
          className={cn(
            "pointer-events-none select-none text-[10.5px] tabular-nums",
            marked ? "fill-foreground font-bold" : "fill-slate-500 dark:fill-slate-400",
          )}
        >
          {toothId}
        </text>
      </g>
    );
  };

  const renderHalf = (half: Half) => {
    const columns = half === "right" ? COLUMNS[dentition] : [...COLUMNS[dentition]].reverse();
    const width = columns.reduce((sum, item) => sum + item, 0) + GAP * (columns.length - 1);
    const gradientId = `${baseId}${half}`;
    let x = 0;
    const positions = columns.map((column) => {
      const position = x;
      x += column + GAP;
      return position;
    });

    return (
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className={styles.half}
        data-half={half}
        data-active={side === half}
        style={{ maxWidth: width * 1.8 }}
      >
        <ToothGradients id={gradientId} />
        <line x1="0" x2={width} y1="127" y2="127" className="stroke-border" strokeWidth="1" />
        {halves[half].upper.map((toothId, index) => renderTooth(toothId, positions[index], columns[index], gradientId))}
        {halves[half].lower.map((toothId, index) => renderTooth(toothId, positions[index], columns[index], gradientId))}
      </svg>
    );
  };

  return (
    <div ref={rootRef} className={styles.stage}>
      <div className={cn(styles.sides, "mb-3 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1")} role="group" aria-label="Lado del paciente">
        {(["right", "left"] as const).map((half) => (
          <button
            key={half}
            type="button"
            aria-pressed={side === half}
            onClick={() => {
              setSide(half);
              setFocusTooth(null);
            }}
            className={cn(
              "h-9 rounded-md text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
              side === half ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {half === "right" ? "Lado derecho" : "Lado izquierdo"}
          </button>
        ))}
      </div>
      <div className={styles.halves} role="group" aria-label="Odontograma. Usa las flechas para cambiar de pieza.">
        {renderHalf("right")}
        {renderHalf("left")}
      </div>
    </div>
  );
}

export function DentitionToggle({ value, onChange }: { value: Dentition; onChange: (value: Dentition) => void }) {
  return (
    <div role="group" aria-label="Dentición" className="inline-flex gap-1 rounded-lg bg-muted p-1">
      {(["permanente", "temporal"] as const).map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={value === item}
          onClick={() => onChange(item)}
          className={cn(
            "h-8 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
            value === item ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item === "permanente" ? "Permanente" : "Temporal"}
        </button>
      ))}
    </div>
  );
}

export function ColorDot({ color }: { color: string }) {
  return <span aria-hidden className="size-3 shrink-0 rounded-[3px] ring-1 ring-black/10 dark:ring-white/50" style={{ backgroundColor: color }} />;
}
