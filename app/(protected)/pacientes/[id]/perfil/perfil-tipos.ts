import type { Diagnostico } from "@/lib/cie10";
import type { SignosVitales } from "@/lib/signos-vitales";

export const SECCIONES = ["resumen", "citas", "tratamientos", "pagos", "archivos"] as const;
export type Seccion = (typeof SECCIONES)[number];

export type AlertaClinica = { nombre: string; detalle: string | null };

export type ConsultaPerfil = {
  motivoConsulta: string | null;
  enfermedadActual: string | null;
  diagnosticos: Diagnostico[];
  control: { dia: string; motivo: string | null } | null;
  diagnostico: string | null;
  observacionesClinicas: string | null;
  notas: string | null;
  examenFisico: string | null;
  signos: SignosVitales;
  piezas: number[];
  total: number;
  descuento: number | null;
  servicios: { id: string; nombre: string; cantidad: number; precio: number }[];
  productos: { id: string; nombre: string; cantidad: number }[];
};

/** El día y la hora ya vienen en la zona de la clínica. */
export type CitaPerfil = {
  id: string;
  dia: string;
  hora: string;
  estado: string;
  motivo: string | null;
  medico: string;
  consultorio: string;
  consulta: ConsultaPerfil | null;
};

export type PlanPerfil = { id: string; nombre: string; estado: string; inicio: string; medico: string | null; etapas: number; hechos: number; pasos: number };

export type FinanciamientoPerfil = { id: string; nombre: string; estado: string; total: number; saldo: number; cuotas: number; pagadas: number; proxima: string | null };

/** Lo que esta persona puede hacer desde el perfil. */
export type PermisosPerfil = {
  editar: boolean;
  constancias: boolean;
  verCitas: boolean;
  crearCitas: boolean;
  editarCitas: boolean;
  verPlanes: boolean;
  crearPlanes: boolean;
  editarPlanes: boolean;
  crearCotizaciones: boolean;
  editarCotizaciones: boolean;
  verCobros: boolean;
};
