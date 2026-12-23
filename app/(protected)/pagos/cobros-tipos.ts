export const PESTANAS = ["por-cobrar", "pagos", "financiamientos"] as const;
export type Pestana = (typeof PESTANAS)[number];

export type CuotaPorCobrar = { id: string; numero: number; monto: number; vence: string };

type Base = {
  /** Identifica la fila: "orden:…" o "financiamiento:…". */
  clave: string;
  id: string;
  pacienteId: string;
  paciente: string;
  concepto: string;
  /** Día en que se generó la orden, o en que vence la próxima cuota. */
  dia: string;
  saldo: number;
};

/** Una fila de "Por cobrar": una orden pendiente, o las cuotas de un financiamiento que aún no tienen orden. */
export type PorCobrar =
  | (Base & { tipo: "orden"; monto: number; abonado: number; financiamientoId: string | null })
  | (Base & { tipo: "cuotas"; cuotas: CuotaPorCobrar[] });

export type OrdenAnulada = { id: string; paciente: string; concepto: string; dia: string; monto: number };

export type PagoRecibido = {
  id: string;
  paciente: string;
  concepto: string;
  dia: string;
  monto: number;
  metodo: string;
  referencia: string | null;
  recibo: string | null;
  estado: string;
  esAbono: boolean;
};

export type PaginaPagos = { pagos: PagoRecibido[]; total: number; pagina: number; paginas: number };

export type FinanciamientoFila = {
  id: string;
  pacienteId: string;
  paciente: string;
  plan: string | null;
  estado: string;
  montoTotal: number;
  saldo: number;
  cuotas: number;
  pagadas: number;
  proxima: string | null;
  /** Fila de "Por cobrar" que se abre al tocar Cobrar. */
  claveCobro: string | null;
};

export type PermisosCobros = { cobrar: boolean; editar: boolean; financiar: boolean };
