"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createAuditLog } from "@/lib/audit-log";
import { requirePermission } from "@/lib/authz";
import { falloAlGuardar, type Resultado } from "@/lib/errores-accion";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { getZonaClinica } from "@/lib/zona-clinica";
import { usadoEntre } from "./datos";
import { AjusteSchema, ProductoSchema, RecalculoSchema, type AjusteDatos, type ProductoDatos, type RecalculoDatos } from "./schema";

const NO_EXISTE = { success: false, error: "Este producto ya no existe." } as const;

const fallo = (error: unknown) =>
  falloAlGuardar(error, { repetido: "Ya tienes un producto con ese nombre.", general: "No se pudo guardar el producto. Intenta de nuevo." });

export async function guardarProducto(id: string | null, entrada: ProductoDatos): Promise<Resultado> {
  try {
    await requirePermission(id ? "editar_inventario" : "crear_inventario");
    const { stock, descripcion, unidad, precioVenta, ...datos } = ProductoSchema.parse(entrada);
    const campos = { ...datos, descripcion: descripcion || null, unidad: unidad || null, precioVenta: datos.tipo === "VENTA" ? precioVenta : null };

    if (id) {
      // La existencia no se toca aquí: pudo cambiar con una consulta mientras el panel estaba abierto.
      const producto = await prisma.producto.findFirst({ where: await tenantWhere<Prisma.ProductoWhereInput>({ id }), select: { id: true } });
      if (!producto) return NO_EXISTE;
      await prisma.producto.update({ where: { id: producto.id }, data: campos });
    } else {
      await prisma.producto.create({ data: await withTenantData({ id: randomUUID(), ...campos, stock, activo: true }) });
    }
    revalidatePath("/inventario");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}

export async function activarProducto(id: string, activo: boolean): Promise<Resultado> {
  try {
    await requirePermission("editar_inventario");
    const { count } = await prisma.producto.updateMany({ where: await tenantWhere<Prisma.ProductoWhereInput>({ id: String(id) }), data: { activo: activo === true } });
    if (!count) return NO_EXISTE;
    revalidatePath("/inventario");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}

/** Bloquea el producto para que dos cambios a la vez no se pisen, y guarda la existencia que devuelve `calcular`. */
async function cambiarExistencia(id: string, calcular: (stock: number, tx: Prisma.TransactionClient, tenantId: string) => Promise<number> | number) {
  const { tenantId } = await getTenantContext();
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Producto WHERE id = ${id} AND tenantId = ${tenantId} FOR UPDATE`;
    const producto = await tx.producto.findFirst({ where: { id, tenantId }, select: { id: true, nombre: true, stock: true } });
    if (!producto) return null;
    const stock = await calcular(producto.stock, tx, tenantId);
    if (stock >= 0) await tx.producto.update({ where: { id: producto.id }, data: { stock } });
    return { ...producto, antes: producto.stock, ahora: stock };
  });
}

export async function ajustarExistencia(id: string, entrada: AjusteDatos): Promise<Resultado> {
  try {
    await requirePermission("editar_inventario");
    const { tipo, cantidad, motivo } = AjusteSchema.parse(entrada);
    const cambio = await cambiarExistencia(String(id), (stock) => (tipo === "conteo" ? cantidad : tipo === "entrada" ? stock + cantidad : stock - cantidad));
    if (!cambio) return NO_EXISTE;
    if (cambio.ahora < 0) return { success: false, error: `Solo quedan ${cambio.antes}. No se pueden sacar ${cantidad}.` };

    await createAuditLog({
      accion: "MODIFICAR",
      entidad: "Producto",
      entidadId: cambio.id,
      resumen: `Ajuste de existencia: ${cambio.nombre}`,
      detalle: `${{ entrada: "Entraron", salida: "Salieron", conteo: "Se contaron" }[tipo]} ${cantidad}.${motivo ? ` Motivo: ${motivo}` : ""}`,
      valoresAntes: { stock: cambio.antes },
      valoresDespues: { stock: cambio.ahora },
    });
    revalidatePath("/inventario");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}

/** Existencia = lo que había al empezar menos lo usado en consultas en esos días. */
export async function recalcularExistencia(id: string, entrada: RecalculoDatos): Promise<Resultado> {
  try {
    await requirePermission("editar_inventario");
    const { desde, hasta, inicial } = RecalculoSchema.parse(entrada);
    const zona = await getZonaClinica();
    let usado = 0;
    const cambio = await cambiarExistencia(String(id), async (_stock, tx, tenantId) => {
      const { _sum } = await tx.consultaProducto.aggregate({ where: { tenantId, productoId: String(id), ...usadoEntre(desde, hasta, zona) }, _sum: { cantidad: true } });
      usado = _sum.cantidad ?? 0;
      return inicial - usado;
    });
    if (!cambio) return NO_EXISTE;
    if (cambio.ahora < 0) return { success: false, error: `En esos días se usaron ${usado}, más de los ${inicial} que había. Revisa la cantidad inicial.` };

    await createAuditLog({
      accion: "MODIFICAR",
      entidad: "Producto",
      entidadId: cambio.id,
      resumen: `Existencia recalculada: ${cambio.nombre}`,
      detalle: `Del ${desde} al ${hasta}: había ${inicial} y se usaron ${usado} en consultas.`,
      valoresAntes: { stock: cambio.antes },
      valoresDespues: { stock: cambio.ahora },
      metadata: { desde, hasta, inicial, usado },
    });
    revalidatePath("/inventario");
    return { success: true };
  } catch (error) {
    return fallo(error);
  }
}
