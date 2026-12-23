import type { ReactNode } from "react";
import styles from "./odontograma.module.css";
import { glyphOf, type OdontogramaEntry, type ToothSurface } from "./treatments";

/** Los dientes se dibujan como superiores (raíz arriba) en un alto de 62. Los inferiores se voltean al colocarlos. */
type ToothKind = "molar" | "premolar" | "canine" | "lateral" | "central";
type ToothShape = { width: number; root: string; crown: string; canals: string[]; tips: [number, number][] };

const SHAPES: Record<ToothKind, ToothShape> = {
  molar: {
    width: 40,
    root: "M4 38C4 25 6 11 10 4c2-3 5-1 6 5 1 8 2 16 4 21 2-5 3-13 4-21 1-6 4-8 6-5 4 7 6 21 6 34Z",
    crown: "M3 36C1 44 2 54 6 59c3 3 8 2 11-1 2-2 4-2 6 0 3 3 8 4 11 1 4-5 5-15 3-23-7-3-27-3-34 0Z",
    canals: ["M11 7C11 20 13 32 17 44", "M29 7C29 20 27 32 23 44"],
    tips: [[11, 5], [29, 5]],
  },
  premolar: {
    width: 26,
    root: "M4 38C5 25 8 9 13 2c5 7 8 23 9 36Z",
    crown: "M3 36C1 44 3 53 8 58c3 4 7 4 10 0 5-5 7-14 5-22-6-3-14-3-20 0Z",
    canals: ["M13 6V45"],
    tips: [[13, 5]],
  },
  canine: {
    width: 26,
    root: "M5 38C6 21 9 5 13 0c4 5 7 21 8 38Z",
    crown: "M4 36C1 44 3 52 8 57l5 7 5-7c5-5 7-13 4-21-5-4-13-4-18 0Z",
    canals: ["M13 5V46"],
    tips: [[13, 4]],
  },
  lateral: {
    width: 24,
    root: "M5 38C6 23 9 8 12 4c3 4 6 19 7 34Z",
    crown: "M4 36C2 44 2 54 4 60c2 2 14 2 16 0 2-6 2-16 0-24-4-3-12-3-16 0Z",
    canals: ["M12 8V45"],
    tips: [[12, 6]],
  },
  central: {
    width: 30,
    root: "M6 38C8 23 11 7 15 4c4 3 7 19 9 34Z",
    crown: "M5 36C2 44 1 55 3 60c3 3 21 3 24 0 2-5 1-16-2-24-5-4-15-4-20 0Z",
    canals: ["M15 8V45"],
    tips: [[15, 6]],
  },
};

const quadrantOf = (toothId: number) => Math.floor(toothId / 10);

export const isTemporary = (toothId: number) => toothId > 50;
export const isUpper = (toothId: number) => [1, 2, 5, 6].includes(quadrantOf(toothId));
/** Cuadrantes que se ven a la izquierda de la pantalla: el lado derecho del paciente. */
export const isPatientRight = (toothId: number) => [1, 4, 5, 8].includes(quadrantOf(toothId));

export function toothShape(toothId: number) {
  const position = toothId % 10;
  if (position >= 6 || (isTemporary(toothId) && position >= 4)) return SHAPES.molar;
  if (position >= 4) return SHAPES.premolar;
  if (position === 3) return SHAPES.canine;
  if (position === 2 || !isUpper(toothId)) return SHAPES.lateral;
  return SHAPES.central;
}

export function toothName(toothId: number) {
  const position = toothId % 10;
  const names = isTemporary(toothId)
    ? ["Incisivo central", "Incisivo lateral", "Canino", "Primer molar", "Segundo molar"]
    : ["Incisivo central", "Incisivo lateral", "Canino", "Primer premolar", "Segundo premolar", "Primer molar", "Segundo molar", "Tercer molar"];
  return `${names[position - 1] ?? "Pieza"}${isTemporary(toothId) ? " temporal" : ""}`;
}

export function surfaceName(toothId: number, surface: ToothSurface) {
  if (surface === "M") return "Mesial";
  if (surface === "D") return "Distal";
  if (surface === "V") return "Vestibular";
  if (surface === "L") return isUpper(toothId) ? "Palatino" : "Lingual";
  return toothId % 10 <= 3 ? "Incisal" : "Oclusal";
}

type SurfaceBox = { path: string; x: number; y: number };

/**
 * Las cinco caras en un cuadro de 30x30, con el centro de cada una para rotularla.
 * Mesial mira siempre a la línea media y vestibular siempre hacia afuera de la boca.
 */
export function surfaceBoxes(toothId: number): Record<ToothSurface, SurfaceBox> {
  const top = { path: "M0 0H30L21 9H9Z", x: 15, y: 4.5 };
  const bottom = { path: "M0 30H30L21 21H9Z", x: 15, y: 25.5 };
  const left = { path: "M0 0V30L9 21V9Z", x: 4.5, y: 15 };
  const right = { path: "M30 0V30L21 21V9Z", x: 25.5, y: 15 };
  const upper = isUpper(toothId);
  const mesialRight = isPatientRight(toothId);

  return {
    V: upper ? top : bottom,
    L: upper ? bottom : top,
    M: mesialRight ? right : left,
    D: mesialRight ? left : right,
    O: { path: "M9 9H21V21H9Z", x: 15, y: 15 },
  };
}

export function ToothGradients({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-root`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#d8c496" />
        <stop offset="1" stopColor="#eaddc0" />
      </linearGradient>
      <linearGradient id={`${id}-crown`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f0e5cb" />
        <stop offset="0.45" stopColor="#fdf9ef" />
        <stop offset="1" stopColor="#faf3e3" />
      </linearGradient>
    </defs>
  );
}

/** Trazo con borde blanco, para que los colores oscuros también se lean en modo oscuro. */
function Stroke({ d, color, width = 2.6 }: { d: string; color: string; width?: number }) {
  const common = { d, fill: "none", strokeLinecap: "round", strokeLinejoin: "round", pathLength: 1, className: styles.stroke } as const;
  return (
    <>
      <path {...common} stroke="#fff" strokeWidth={width + 2} />
      <path {...common} stroke={color} strokeWidth={width} />
    </>
  );
}

function WholeToothMark({ entry, shape }: { entry: OdontogramaEntry; shape: ToothShape }): ReactNode {
  const { color } = entry;
  const w = shape.width;
  const c = w / 2;

  switch (glyphOf(entry.treatmentId)) {
    case "missing":
    case "cross":
      return <Stroke d={`M${c - 10} 14L${c + 10} 52M${c + 10} 14L${c - 10} 52`} color={color} width={3} />;
    case "canal":
      return shape.canals.map((canal) => <Stroke key={canal} d={canal} color={color} />);
    case "pulp":
      return <ellipse cx={c} cy="46" rx="5" ry="4" fill={color} stroke="#fff" />;
    case "apex":
      return shape.tips.map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" fill={color} stroke="#fff" />);
    case "implant":
      return (
        <>
          <path d={`M${c - 7} 37L${c - 4} 7Q${c} 2 ${c + 4} 7L${c + 7} 37Z`} fill={color} stroke="#fff" />
          <path d={`M${c - 5} 13H${c + 5}M${c - 5.6} 19H${c + 5.6}M${c - 6.2} 25H${c + 6.2}M${c - 6.8} 31H${c + 6.8}`} stroke="#fff" strokeWidth="1.4" />
        </>
      );
    case "gum":
      return <Stroke d={`M1 38Q${c / 2} 30 ${c} 36Q${c * 1.5} 30 ${w - 1} 38`} color={color} />;
    case "mobility":
      return <Stroke d={`M${c - 9} 48H${c + 9}M${c - 5} 44l-4 4 4 4M${c + 5} 44l4 4-4 4`} color={color} width={2.2} />;
    case "bracket":
      return (
        <>
          <path d={`M-2 48H${w + 2}`} stroke={color} strokeWidth="1.6" />
          <rect x={c - 5} y="43.5" width="10" height="9" rx="1.5" fill={color} stroke="#fff" />
        </>
      );
    case "fracture":
      return <Stroke d={`M${c - 9} 24l5-5 4 6 4-6 5 5`} color={color} width={2.2} />;
    default:
      return <path d={shape.crown} fill="none" stroke={color} strokeWidth="2.6" />;
  }
}

/** Cómo entra cada marca: el implante baja, las piezas pequeñas saltan y los trazos se dibujan. */
const MARK_MOTION: Partial<Record<ReturnType<typeof glyphOf>, string>> = {
  implant: "newDrop",
  pulp: "newPop",
  apex: "newPop",
  bracket: "newPop",
  outline: "newPop",
};

/** Diente con sus registros de pieza completa. Va dentro de un <svg> que incluya <ToothGradients>. */
export function ToothBody({
  toothId,
  gradientId,
  entries = [],
  isNew,
}: {
  toothId: number;
  gradientId: string;
  entries?: OdontogramaEntry[];
  /** Registros recién hechos: se dibujan con animación. */
  isNew?: (entry: OdontogramaEntry) => boolean;
}) {
  const shape = toothShape(toothId);
  const whole = entries.filter((entry) => entry.surface === "FULL");
  const glyphs = whole.map((entry) => glyphOf(entry.treatmentId));
  const missing = glyphs.includes("missing");
  const implant = glyphs.includes("implant");
  const palatalRoot = isUpper(toothId) && shape === SHAPES.molar && !implant;

  return (
    <>
      {missing ? (
        <g fill="none" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="3 2.4">
          <path d={shape.root} />
          <path d={shape.crown} />
        </g>
      ) : (
        <g opacity={glyphs.includes("cross") ? 0.4 : 1} stroke="#bfa56c" strokeWidth="0.7">
          {palatalRoot ? <path d="M14 34C15 20 17 9 20 7c3 2 5 13 6 27Z" fill="#c4ad7d" /> : null}
          {implant ? null : <path d={shape.root} fill={`url(#${gradientId}-root)`} />}
          <path d={shape.crown} fill={`url(#${gradientId}-crown)`} />
        </g>
      )}
      {whole.map((entry, index) => (
        <g key={`${entry.treatmentId}-${index}`} className={isNew?.(entry) ? styles[MARK_MOTION[glyphOf(entry.treatmentId)] ?? "newDraw"] : undefined}>
          <WholeToothMark entry={entry} shape={shape} />
        </g>
      ))}
    </>
  );
}
