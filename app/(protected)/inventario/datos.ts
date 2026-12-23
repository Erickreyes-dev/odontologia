import "server-only";

import { rangoDeDias } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import type { ProductoFila, UsoProducto } from "./schema";

export async function getProductos(): Promise<ProductoFila[]> {
  const productos = await prisma.producto.findMany({ where: await tenantWhere<Prisma.ProductoWhereInput>(), orderBy: { nombre: "asc" } });
  return productos.map((producto) => ({
    id: producto.id,
    nombre: producto.nombre,
    descripcion: producto.descripcion ?? "",
    tipo: producto.tipo,
    precioVenta: producto.precioVenta === null ? null : Number(producto.precioVenta),
    unidad: producto.unidad ?? "",
    stock: producto.stock,
    stockMinimo: producto.stockMinimo,
    activo: producto.activo,
  }));
}

/** Productos usados en las consultas de esos días. Si la consulta no tiene fecha, cuenta el día en que se anotó. */
export const usadoEntre = (desde: string, hasta: string, zona: string) => {
  const rango = rangoDeDias(desde, hasta, zona);
  return { OR: [{ consulta: { fechaConsulta: rango } }, { consulta: { fechaConsulta: null }, createAt: rango }] } satisfies Prisma.ConsultaProductoWhereInput;
};

export async function getUso(desde: string, hasta: string, zona: string): Promise<UsoProducto[]> {
  const usos = await prisma.consultaProducto.findMany({
    where: await tenantWhere<Prisma.ConsultaProductoWhereInput>(usadoEntre(desde, hasta, zona)),
    select: {
      cantidad: true,
      consultaId: true,
      producto: { select: { id: true, nombre: true, unidad: true } },
      consulta: { select: { detalles: { select: { servicio: { select: { nombre: true } } } } } },
    },
  });

  const productos = new Map<string, { nombre: string; unidad: string; total: number; consultas: Set<string>; servicios: Map<string, number> }>();
  for (const { cantidad, consultaId, producto, consulta } of usos) {
    const uso = productos.get(producto.id) ?? { nombre: producto.nombre, unidad: producto.unidad ?? "", total: 0, consultas: new Set<string>(), servicios: new Map<string, number>() };
    uso.total += cantidad;
    uso.consultas.add(consultaId);
    for (const nombre of new Set(consulta.detalles.map((detalle) => detalle.servicio.nombre))) uso.servicios.set(nombre, (uso.servicios.get(nombre) ?? 0) + cantidad);
    productos.set(producto.id, uso);
  }

  return [...productos]
    .map(([id, uso]) => ({
      id,
      nombre: uso.nombre,
      unidad: uso.unidad,
      total: uso.total,
      consultas: uso.consultas.size,
      servicios: [...uso.servicios].map(([nombre, cantidad]) => ({ nombre, cantidad })).sort((a, b) => b.cantidad - a.cantidad),
    }))
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
}
