import "server-only";

import { diaEnZona, edadTexto, horaEnZona, instante } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import { diaGuardado } from "./[id]/perfil/perfil-datos";
import type { FiltrosPacientes, Orden, PaginaPacientes, ResumenPacientes, Vista } from "./lista-tipos";

/* Quien llama comprueba el permiso `ver_pacientes`. */

const POR_PAGINA = 20;

const ORDEN: Record<Orden, Prisma.PacienteOrderByWithRelationInput[]> = {
  nombre: [{ nombre: "asc" }, { apellido: "asc" }, { id: "asc" }],
  apellido: [{ apellido: "asc" }, { nombre: "asc" }, { id: "asc" }],
  recientes: [{ createAt: "desc" }, { id: "asc" }],
};

const citaPorVenir = (): Prisma.CitaWhereInput => ({ estado: "programada", fechaHora: { gte: new Date() } });

const deVista = (vista: Vista): Prisma.PacienteWhereInput =>
  vista === "inactivos" ? { activo: false } : vista === "con-cita" ? { citas: { some: citaPorVenir() } } : {};

/** "15/3/1990" o "1990-03-15" → el rango de ese día de nacimiento. */
function rangoNacimiento(texto: string) {
  const partes = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const iso = partes ? `${partes[3]}-${partes[2].padStart(2, "0")}-${partes[1].padStart(2, "0")}` : texto;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const desde = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(desde.getTime()) ? null : { gte: desde, lt: new Date(desde.getTime() + 86_400_000) };
}

function queCoincida(buscar: string): Prisma.PacienteWhereInput {
  if (!buscar) return {};
  const nacimiento = rangoNacimiento(buscar);
  return {
    OR: [
      // Cada palabra puede estar en el nombre o en el apellido, para que "Ana Mejía" encuentre a Ana Mejía.
      { AND: buscar.split(/\s+/).map((palabra) => ({ OR: [{ nombre: { contains: palabra } }, { apellido: { contains: palabra } }] })) },
      { identidad: { contains: buscar } },
      { telefono: { contains: buscar } },
      { correo: { contains: buscar } },
      ...(nacimiento ? [{ fechaNacimiento: nacimiento }] : []),
    ],
  };
}

export async function getPaginaPacientes(filtros: FiltrosPacientes, zona: string): Promise<PaginaPacientes> {
  const where = await tenantWhere<Prisma.PacienteWhereInput>({
    AND: [deVista(filtros.vista), queCoincida(filtros.buscar), filtros.genero ? { genero: filtros.genero } : {}],
  });
  const total = await prisma.paciente.count({ where });
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(filtros.pagina, paginas);

  const registros = await prisma.paciente.findMany({
    where,
    orderBy: ORDEN[filtros.orden],
    skip: (pagina - 1) * POR_PAGINA,
    take: POR_PAGINA,
    select: {
      id: true,
      nombre: true,
      apellido: true,
      identidad: true,
      fechaNacimiento: true,
      genero: true,
      telefono: true,
      correo: true,
      activo: true,
      citas: {
        where: { estado: "atendida", fechaHora: { lte: new Date() } },
        orderBy: { fechaHora: "desc" },
        take: 1,
        select: { fechaHora: true, motivo: true, consulta: { select: { detalles: { select: { servicio: { select: { nombre: true } } } } } } },
      },
    },
  });

  const porVenir = await prisma.cita.findMany({
    where: await tenantWhere<Prisma.CitaWhereInput>({ ...citaPorVenir(), pacienteId: { in: registros.map(({ id }) => id) } }),
    orderBy: { fechaHora: "desc" },
    select: { pacienteId: true, fechaHora: true },
  });
  // Van de la más lejana a la más cercana, así que queda la más cercana de cada paciente.
  const proximas = new Map(porVenir.map((cita) => [cita.pacienteId, cita.fechaHora]));

  const hoy = diaEnZona(new Date(), zona);
  const pacientes = registros.map(({ citas: [ultima], ...paciente }) => {
    const proxima = proximas.get(paciente.id);
    // El diagnóstico no se muestra: esta lista también la ve quien no es médico.
    const servicios = ultima?.consulta?.detalles.map(({ servicio }) => servicio.nombre).join(", ");
    return {
      id: paciente.id,
      nombre: `${paciente.nombre} ${paciente.apellido}`.trim(),
      iniciales: [paciente.nombre, paciente.apellido].map((texto) => Array.from(texto.trim())[0] ?? "").join("").toUpperCase(),
      identidad: paciente.identidad,
      edad: paciente.fechaNacimiento ? edadTexto(diaGuardado(paciente.fechaNacimiento, zona), hoy) : null,
      genero: paciente.genero,
      telefono: paciente.telefono,
      correo: paciente.correo,
      activo: paciente.activo,
      ultima: ultima ? { dia: diaEnZona(ultima.fechaHora, zona), detalle: servicios || ultima.motivo } : null,
      proxima: proxima ? { dia: diaEnZona(proxima, zona), hora: horaEnZona(proxima, zona) } : null,
    };
  });

  return { pacientes, total, pagina, paginas };
}

export async function getResumenPacientes(hoy: string, zona: string): Promise<ResumenPacientes> {
  const contar = async (where: Prisma.PacienteWhereInput) => prisma.paciente.count({ where: await tenantWhere<Prisma.PacienteWhereInput>(where) });
  const [todos, conCita, inactivos, nuevosDelMes] = await Promise.all([
    contar({}),
    contar(deVista("con-cita")),
    contar(deVista("inactivos")),
    contar({ createAt: { gte: instante(`${hoy.slice(0, 7)}-01`, "00:00", zona) } }),
  ]);
  return { todos, "con-cita": conCita, inactivos, nuevosDelMes };
}
