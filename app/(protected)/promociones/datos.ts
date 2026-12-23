import "server-only";

import { diaEnZona } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import { getZonaClinica } from "@/lib/zona-clinica";
import type { PromocionFila, ServicioOpcion } from "./schema";

const ORDEN = { vigente: 0, programada: 1, vencida: 2 };

export async function getPromociones(): Promise<PromocionFila[]> {
  const zona = await getZonaClinica();
  const ahora = new Date();
  const promociones = await prisma.promocion.findMany({
    where: await tenantWhere<Prisma.PromocionWhereInput>(),
    include: { servicios: { include: { servicio: { select: { nombre: true, precioBase: true } } }, orderBy: { createAt: "asc" } } },
    orderBy: { createAt: "desc" },
  });

  return promociones
    .map((promocion) => ({
      id: promocion.id,
      nombre: promocion.nombre,
      descripcion: promocion.descripcion ?? "",
      precioReferencial: Number(promocion.precioReferencial),
      precioPromocional: Number(promocion.precioPromocional),
      desde: promocion.fechaInicio ? diaEnZona(promocion.fechaInicio, zona) : "",
      hasta: promocion.fechaFin ? diaEnZona(promocion.fechaFin, zona) : "",
      situacion: promocion.fechaFin && promocion.fechaFin < ahora ? ("vencida" as const) : promocion.fechaInicio && promocion.fechaInicio > ahora ? ("programada" as const) : ("vigente" as const),
      activo: promocion.activo,
      mostrarEnLanding: promocion.mostrarEnLanding,
      servicios: promocion.servicios.map(({ servicioId, cantidad, precioAplicado, servicio }) => ({
        servicioId,
        cantidad,
        precioAplicado: Number(precioAplicado ?? servicio.precioBase),
        nombre: servicio.nombre,
      })),
    }))
    .sort((a, b) => ORDEN[a.situacion] - ORDEN[b.situacion]);
}

export async function getServiciosParaPromocion(): Promise<ServicioOpcion[]> {
  const servicios = await prisma.servicio.findMany({
    where: await tenantWhere<Prisma.ServicioWhereInput>({ activo: true }),
    select: { id: true, nombre: true, precioBase: true },
    orderBy: { nombre: "asc" },
  });
  return servicios.map((servicio) => ({ ...servicio, precioBase: Number(servicio.precioBase) }));
}
