export const VISTAS = ["dia", "mes", "lista"] as const;
export type Vista = (typeof VISTAS)[number];

/** Cita lista para mostrar. El día y la hora ya vienen en la zona de la clínica. */
export type CitaAgenda = {
  id: string;
  dia: string;
  hora: string;
  estado: string;
  motivo: string | null;
  observacion: string | null;
  pacienteId: string;
  paciente: string;
  telefono: string | null;
  medicoId: string;
  medico: string;
  consultorioId: string;
  consultorio: string;
  /** Día en que salió el recordatorio automático por correo. */
  recordatorio: string | null;
};

export type Solicitud = {
  id: string;
  nombre: string;
  correo: string;
  telefono: string;
  motivo: string;
  /** Día que pidió el paciente. */
  dia: string;
};

export type DoctorAgenda = { id: string; nombre: string };

export type FiltrosLista = { desde: string; hasta: string; buscar: string; estado: string; pagina: number };
export type ListaCitas = FiltrosLista & { citas: CitaAgenda[]; total: number; paginas: number };

export type PermisosAgenda = { crear: boolean; editar: boolean; crearPacientes: boolean };

/** Con qué datos se abre el formulario de cita. */
export type InicioFormulario = {
  /** Con cita, el formulario edita en lugar de crear. */
  cita?: CitaAgenda;
  solicitud?: Solicitud;
  pacienteId?: string;
  medicoId?: string;
  dia?: string;
  hora?: string;
  motivo?: string;
  /** Etapa de un plan de tratamiento que se va a atender en esta cita. */
  seguimientoId?: string;
};

export type DatosFormulario = {
  pacientes: { id: string; nombre: string; identidad: string; telefono: string | null; correo: string | null }[];
  medicos: DoctorAgenda[];
  consultorios: { id: string; nombre: string }[];
};
