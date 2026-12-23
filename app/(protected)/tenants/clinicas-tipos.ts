export const PERIODOS = [
  { value: "mensual", label: "Mensual", meses: 1 },
  { value: "trimestral", label: "Trimestral", meses: 3 },
  { value: "semestral", label: "Semestral", meses: 6 },
  { value: "anual", label: "Anual", meses: 12 },
] as const;

export type Periodo = (typeof PERIODOS)[number]["value"];

export const periodoDe = (valor: string) => PERIODOS.find((periodo) => periodo.value === valor) ?? PERIODOS[0];

export const ESTADOS = {
  "al-dia": "Al día",
  prueba: "En prueba",
  "por-vencer": "Por vencer",
  vencida: "Vencida",
  "sin-pagar": "Sin terminar el registro",
  desactivada: "Desactivada",
} as const;

export type EstadoClinica = keyof typeof ESTADOS;

/** Grupos por los que se filtra la lista. */
export const FILTROS: { value: EstadoClinica | "todas"; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "al-dia", label: "Al día" },
  { value: "prueba", label: "En prueba" },
  { value: "por-vencer", label: "Por vencer" },
  { value: "vencida", label: "Vencidas" },
  { value: "sin-pagar", label: "Sin terminar" },
  { value: "desactivada", label: "Desactivadas" },
];

export type ClinicaBase = {
  id: string;
  nombre: string;
  slug: string;
  correo: string | null;
  plan: string;
  periodo: string;
  estado: EstadoClinica;
  /** Último día con acceso, en la zona de la clínica que administra el sitio. */
  vence: string | null;
  /** Días que faltan para vencer. Negativo si ya venció. */
  dias: number | null;
  desde: string;
  esDelSitio: boolean;
};

export type ClinicaFila = ClinicaBase & {
  usuarios: number;
  maxUsuarios: number;
  pacientes: number;
  ultimaActividad: string | null;
};

export type PaqueteOpcion = { id: string; nombre: string; maxUsuarios: number; activo: boolean; precios: Record<Periodo, number>; trialDias: number };

export const dolares = (monto: number) =>
  `US$ ${monto.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(monto) ? 0 : 2, maximumFractionDigits: 2 })}`;

export const textoVence = (dias: number | null) => {
  if (dias === null) return "Sin fecha";
  if (dias < -1) return `Venció hace ${-dias} días`;
  if (dias === -1) return "Venció ayer";
  if (dias === 0) return "Vence hoy";
  if (dias === 1) return "Vence mañana";
  return `Faltan ${dias} días`;
};
