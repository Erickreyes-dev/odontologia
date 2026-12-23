import "server-only";

import { format } from "date-fns";
import { diaEnZona, horaEnZona, rangoDeDias } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { solicitudSinResponder } from "@/lib/solicitudes";
import { tenantWhere } from "@/lib/tenant-query";
import type { CitaAgenda, DoctorAgenda, FiltrosLista, ListaCitas, Solicitud } from "./agenda-tipos";

const POR_PAGINA = 25;

const seleccion = {
  id: true,
  fechaHora: true,
  estado: true,
  motivo: true,
  observacion: true,
  pacienteId: true,
  medicoId: true,
  consultorioId: true,
  recordatorioEnviadoAt: true,
  paciente: { select: { nombre: true, apellido: true, telefono: true } },
  medico: { select: { empleado: { select: { nombre: true, apellido: true } } } },
  consultorio: { select: { nombre: true } },
} satisfies Prisma.CitaSelect;

type Registro = Prisma.CitaGetPayload<{ select: typeof seleccion }>;

const aCitaAgenda = (cita: Registro, zona: string): CitaAgenda => ({
  id: cita.id,
  dia: diaEnZona(cita.fechaHora, zona),
  hora: horaEnZona(cita.fechaHora, zona),
  estado: cita.estado,
  motivo: cita.motivo,
  observacion: cita.observacion,
  pacienteId: cita.pacienteId,
  paciente: `${cita.paciente.nombre} ${cita.paciente.apellido}`,
  telefono: cita.paciente.telefono,
  medicoId: cita.medicoId,
  medico: `${cita.medico.empleado.nombre} ${cita.medico.empleado.apellido}`,
  consultorioId: cita.consultorioId,
  consultorio: cita.consultorio.nombre,
  recordatorio: cita.recordatorioEnviadoAt && diaEnZona(cita.recordatorioEnviadoAt, zona),
});

export async function getCitasEntre(desde: string, hasta: string, zona: string): Promise<CitaAgenda[]> {
  const citas = await prisma.cita.findMany({
    where: await tenantWhere<Prisma.CitaWhereInput>({ fechaHora: rangoDeDias(desde, hasta, zona) }),
    select: seleccion,
    orderBy: { fechaHora: "asc" },
  });
  return citas.map((cita) => aCitaAgenda(cita, zona));
}

export async function getCitaAgenda(id: string, zona: string): Promise<CitaAgenda | null> {
  const cita = await prisma.cita.findFirst({ where: await tenantWhere<Prisma.CitaWhereInput>({ id }), select: seleccion });
  return cita ? aCitaAgenda(cita, zona) : null;
}

function filtroLista({ desde, hasta, buscar, estado }: Omit<FiltrosLista, "pagina">, zona: string): Prisma.CitaWhereInput {
  // Cada palabra debe aparecer en algún dato: así se encuentra "Ana Banegas" aunque nombre y apellido estén separados.
  const palabras = buscar.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  return {
    fechaHora: rangoDeDias(desde, hasta, zona),
    ...(estado && { estado }),
    AND: palabras.map((palabra) => ({
      OR: [
        { motivo: { contains: palabra } },
        { observacion: { contains: palabra } },
        { paciente: { nombre: { contains: palabra } } },
        { paciente: { apellido: { contains: palabra } } },
        { paciente: { identidad: { contains: palabra } } },
        { consultorio: { nombre: { contains: palabra } } },
        { medico: { empleado: { nombre: { contains: palabra } } } },
        { medico: { empleado: { apellido: { contains: palabra } } } },
      ],
    })),
  };
}

export async function getListaCitas(filtros: FiltrosLista, zona: string): Promise<ListaCitas> {
  const where = await tenantWhere<Prisma.CitaWhereInput>(filtroLista(filtros, zona));
  const total = await prisma.cita.count({ where });
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(filtros.pagina, paginas);
  const citas = await prisma.cita.findMany({
    where,
    select: seleccion,
    orderBy: { fechaHora: "asc" },
    skip: (pagina - 1) * POR_PAGINA,
    take: POR_PAGINA,
  });
  return { ...filtros, pagina, citas: citas.map((cita) => aCitaAgenda(cita, zona)), total, paginas };
}

export async function getCitasExcel(filtros: Omit<FiltrosLista, "pagina">, zona: string) {
  const citas = await prisma.cita.findMany({
    where: await tenantWhere<Prisma.CitaWhereInput>(filtroLista(filtros, zona)),
    select: { ...seleccion, paciente: { select: { nombre: true, apellido: true, telefono: true, identidad: true } } },
    orderBy: { fechaHora: "asc" },
  });
  return citas.map((cita) => ({ ...aCitaAgenda(cita, zona), identidad: cita.paciente.identidad }));
}

/** Días del rango con al menos una cita que no se canceló. */
export async function getDiasConCitas(desde: string, hasta: string, zona: string): Promise<string[]> {
  const citas = await prisma.cita.findMany({
    where: await tenantWhere<Prisma.CitaWhereInput>({ fechaHora: rangoDeDias(desde, hasta, zona), estado: { not: "cancelada" } }),
    select: { fechaHora: true },
  });
  return Array.from(new Set(citas.map((cita) => diaEnZona(cita.fechaHora, zona))));
}

export async function getDoctoresAgenda(): Promise<DoctorAgenda[]> {
  const medicos = await prisma.medico.findMany({
    where: await tenantWhere<Prisma.MedicoWhereInput>({ activo: true }),
    select: { idEmpleado: true, empleado: { select: { nombre: true, apellido: true } } },
    orderBy: { createAt: "asc" },
  });
  return medicos.map((medico) => ({ id: medico.idEmpleado, nombre: `${medico.empleado.nombre} ${medico.empleado.apellido}` }));
}

export async function getSolicitudesSinResponder(): Promise<Solicitud[]> {
  const solicitudes = await prisma.solicitudCitaPublica.findMany({
    where: await tenantWhere<Prisma.SolicitudCitaPublicaWhereInput>(solicitudSinResponder()),
    orderBy: [{ fechaSolicitada: "asc" }, { createAt: "asc" }],
  });
  return solicitudes.map((solicitud) => ({
    id: solicitud.id,
    nombre: solicitud.nombrePaciente,
    correo: solicitud.correoPaciente,
    telefono: solicitud.telefonoPaciente,
    motivo: solicitud.motivo,
    // La página pública guarda el día a medianoche del servidor, así que se lee en esa misma zona.
    dia: format(solicitud.fechaSolicitada, "yyyy-MM-dd"),
  }));
}
