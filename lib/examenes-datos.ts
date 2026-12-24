import "server-only";

import { claveExamen, examenSchema, LISTA_BASE, type Examen, type OrdenExamenGuardada } from "@/lib/examenes";
import { diaEnZona } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";

const DETALLE = {
  medico: { select: { numeroColegiado: true, profesion: { select: { nombre: true } }, empleado: { select: { nombre: true, apellido: true } } } },
  archivos: { select: { id: true, nombre: true, key: true }, orderBy: { createAt: "asc" } },
} satisfies Prisma.OrdenExamenInclude;

/** Quien llama comprueba el permiso. Devuelve las órdenes de esta clínica que cumplen el filtro, la más reciente primero. */
export async function getOrdenesExamen(filtro: { id: string } | { pacienteId: string }, zona: string): Promise<OrdenExamenGuardada[]> {
  const ordenes = await prisma.ordenExamen.findMany({ where: await tenantWhere<Prisma.OrdenExamenWhereInput>(filtro), include: DETALLE, orderBy: { fecha: "desc" } });
  return ordenes.map((orden) => ({
    id: orden.id,
    citaId: orden.citaId,
    dia: diaEnZona(orden.fecha, zona),
    medico: `${orden.medico.empleado.nombre} ${orden.medico.empleado.apellido}`.trim(),
    profesion: orden.medico.profesion.nombre,
    colegiado: orden.medico.numeroColegiado,
    examenes: examenSchema.array().catch([]).parse(orden.examenes),
    motivo: orden.motivo,
    indicaciones: orden.indicaciones,
    anulada: orden.anulada,
    resultados: orden.resultadosAt ? diaEnZona(orden.resultadosAt, zona) : null,
    archivos: orden.archivos,
  }));
}

export type ExamenLista = Examen & { oculto: boolean; propio: boolean };

/** La lista base con los cambios de esta clínica, también lo que ocultó. */
export async function getListaExamenes(): Promise<ExamenLista[]> {
  const cambios = await prisma.examenClinica.findMany({ where: await tenantWhere<Prisma.ExamenClinicaWhereInput>(), orderBy: { nombre: "asc" } });
  const ocultos = new Set(cambios.filter((cambio) => cambio.oculto).map(claveExamen));
  return [
    ...LISTA_BASE.map((examen) => ({ ...examen, oculto: ocultos.has(claveExamen(examen)), propio: false })),
    ...cambios.filter((cambio) => !cambio.oculto).map(({ grupo, nombre }) => ({ grupo, nombre, oculto: false, propio: true })),
  ];
}

export type OrdenPendiente = { id: string; pacienteId: string; paciente: string; telefono: string | null; medico: string; dia: string; examenes: number };

export const MAXIMO_PENDIENTES = 300;

/** Órdenes cuyos resultados no han vuelto, la más antigua primero. */
export async function getOrdenesPendientes(zona: string): Promise<OrdenPendiente[]> {
  const ordenes = await prisma.ordenExamen.findMany({
    where: await tenantWhere<Prisma.OrdenExamenWhereInput>({ anulada: false, resultadosAt: null }),
    select: {
      id: true, fecha: true, examenes: true,
      paciente: { select: { id: true, nombre: true, apellido: true, telefono: true } },
      medico: { select: { empleado: { select: { nombre: true, apellido: true } } } },
    },
    orderBy: { fecha: "asc" },
    take: MAXIMO_PENDIENTES,
  });
  return ordenes.map((orden) => ({
    id: orden.id,
    pacienteId: orden.paciente.id,
    paciente: `${orden.paciente.nombre} ${orden.paciente.apellido}`.trim(),
    telefono: orden.paciente.telefono,
    medico: `${orden.medico.empleado.nombre} ${orden.medico.empleado.apellido}`.trim(),
    dia: diaEnZona(orden.fecha, zona),
    examenes: Array.isArray(orden.examenes) ? orden.examenes.length : 0,
  }));
}
