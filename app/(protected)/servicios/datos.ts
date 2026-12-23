import "server-only";

import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import type { Profesional, ServicioFila } from "./schema";

export async function getServicios(): Promise<ServicioFila[]> {
  const servicios = await prisma.servicio.findMany({
    where: await tenantWhere<Prisma.ServicioWhereInput>(),
    orderBy: { nombre: "asc" },
    include: {
      medicosServicios: {
        select: { porcentajeHonorario: true, medico: { select: { idEmpleado: true, activo: true, empleado: { select: { nombre: true, apellido: true, activo: true } } } } },
      },
    },
  });

  return servicios.map((servicio) => ({
    id: servicio.id,
    nombre: servicio.nombre,
    descripcion: servicio.descripcion ?? "",
    precioBase: Number(servicio.precioBase),
    duracionMin: servicio.duracionMin,
    activo: servicio.activo,
    mostrarEnLanding: servicio.mostrarEnLanding,
    mostrarPrecio: servicio.mostrarPrecio,
    requiereLaboratorio: servicio.requiereLaboratorio,
    medicos: servicio.medicosServicios.map(({ medico, porcentajeHonorario }) => ({
      idEmpleado: medico.idEmpleado,
      nombre: `${medico.empleado.nombre} ${medico.empleado.apellido}`,
      porcentajeHonorario: Number(porcentajeHonorario),
      activo: medico.activo && medico.empleado.activo,
    })),
  }));
}

export async function getProfesionales(): Promise<Profesional[]> {
  const medicos = await prisma.medico.findMany({
    where: await tenantWhere<Prisma.MedicoWhereInput>({ activo: true, empleado: { activo: true } }),
    select: { idEmpleado: true, empleado: { select: { nombre: true, apellido: true } } },
    orderBy: { empleado: { nombre: "asc" } },
  });
  return medicos.map(({ idEmpleado, empleado }) => ({ idEmpleado, nombre: `${empleado.nombre} ${empleado.apellido}` }));
}
