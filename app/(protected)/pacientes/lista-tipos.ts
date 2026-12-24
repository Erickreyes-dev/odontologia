export const VISTAS = ["todos", "con-cita", "inactivos"] as const;
export type Vista = (typeof VISTAS)[number];

export const ORDENES = [
  { valor: "nombre", texto: "Nombre, A a Z" },
  { valor: "apellido", texto: "Apellido, A a Z" },
  { valor: "recientes", texto: "Agregados hace poco" },
] as const;
export type Orden = (typeof ORDENES)[number]["valor"];

export const GENEROS = ["Femenino", "Masculino", "Otro"] as const;

export type FiltrosPacientes = { vista: Vista; buscar: string; genero: string; orden: Orden; pagina: number };

export type PacienteFila = {
  id: string;
  nombre: string;
  iniciales: string;
  identidad: string;
  edad: string | null;
  genero: string | null;
  telefono: string | null;
  correo: string | null;
  activo: boolean;
  ultima: { dia: string; detalle: string | null } | null;
  proxima: { dia: string; hora: string } | null;
};

export type PaginaPacientes = { pacientes: PacienteFila[]; total: number; pagina: number; paginas: number };
export type ResumenPacientes = Record<Vista, number> & { nuevosDelMes: number };
