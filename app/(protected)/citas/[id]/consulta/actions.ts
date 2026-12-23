"use server";

import { requirePermission } from "@/lib/authz";
import { deleteTenantFileFromS3 } from "@/lib/s3";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { Consulta, ConsultaSchema } from "./schema";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { getTenantContext } from "@/lib/tenant";
import { Prisma } from "@/lib/generated/prisma";
import { createAuditLog } from "@/lib/audit-log";

const parsePiezasTratadas = (value: string | null | undefined): number[] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is number => typeof item === "number");
  } catch {
    return [];
  }
};

const parseOdontogramaDetalle = (value: string | null | undefined): Consulta["odontogramaDetalle"] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

async function calcularTotalProductosVenta(
  tx: Prisma.TransactionClient | typeof prisma,
  productos: { productoId: string; cantidad: number }[]
) {
  if (!productos.length) return 0;

  const productosDB = await tx.producto.findMany({
    where: { id: { in: productos.map((p) => p.productoId) } },
    select: { id: true, tipo: true, precioVenta: true },
  });

  const map = new Map(productosDB.map((p) => [p.id, p]));
  return productos.reduce((acc, item) => {
    const producto = map.get(item.productoId);
    if (!producto || producto.tipo !== "VENTA") return acc;
    return acc + Number(producto.precioVenta ?? 0) * item.cantidad;
  }, 0);
}


function acumularCantidades(productos: { productoId: string; cantidad: number }[]) {
  const cantidades = new Map<string, number>();
  for (const producto of productos) {
    cantidades.set(producto.productoId, (cantidades.get(producto.productoId) ?? 0) + producto.cantidad);
  }
  return cantidades;
}

function calcularAjustesStock(
  productosAnteriores: { productoId: string; cantidad: number }[],
  productosActuales: { productoId: string; cantidad: number }[]
) {
  const anteriores = acumularCantidades(productosAnteriores);
  const actuales = acumularCantidades(productosActuales);
  const productosIds = new Set([...anteriores.keys(), ...actuales.keys()]);
  const ajustes = new Map<string, number>();

  for (const productoId of productosIds) {
    const delta = (actuales.get(productoId) ?? 0) - (anteriores.get(productoId) ?? 0);
    if (delta !== 0) ajustes.set(productoId, delta);
  }

  return ajustes;
}


async function ajustarStockProductosConsulta(
  tx: Prisma.TransactionClient,
  tenantId: string,
  consultaId: string,
  productosAnteriores: { productoId: string; cantidad: number }[],
  productosActuales: { productoId: string; cantidad: number }[]
) {
  const stockAjustes = calcularAjustesStock(productosAnteriores, productosActuales);
  if (stockAjustes.size === 0) return;

  const productosIds = Array.from(stockAjustes.keys());
  const productosDB = await tx.producto.findMany({
    where: { tenantId, id: { in: productosIds } },
    select: { id: true, stock: true, nombre: true },
  });
  const stockMap = new Map(productosDB.map((producto) => [producto.id, producto]));

  for (const [productoId, delta] of stockAjustes.entries()) {
    const productoDB = stockMap.get(productoId);
    if (!productoDB) throw new Error("Uno de los productos seleccionados no existe en este tenant");
    if (delta > 0 && productoDB.stock < delta) {
      throw new Error(`Stock insuficiente para ${productoDB.nombre}. Disponible: ${productoDB.stock}`);
    }

    const actualizado = await tx.producto.update({
      where: { id: productoId },
      data: {
        stock: delta > 0 ? { decrement: delta } : { increment: Math.abs(delta) },
      },
    });

    await createAuditLog({
      accion: "MODIFICAR",
      entidad: "Producto",
      entidadId: productoId,
      resumen: `Stock ${delta > 0 ? "rebajado" : "reintegrado"}: ${productoDB.nombre}`,
      detalle: `Ajuste automático por productos registrados en la consulta ${consultaId}.`,
      valoresAntes: { id: productoId, nombre: productoDB.nombre, stock: productoDB.stock },
      valoresDespues: { id: productoId, nombre: productoDB.nombre, stock: actualizado.stock },
      metadata: { consultaId, cantidadAjustada: delta, motivo: "consulta_producto" },
    }, tx);
  }
}

async function validarStockDisponible(
  tx: Prisma.TransactionClient,
  productos: { productoId: string; cantidad: number }[]
) {
  if (!productos.length) return;

  const requeridos = new Map<string, number>();
  for (const producto of productos) {
    requeridos.set(
      producto.productoId,
      (requeridos.get(producto.productoId) ?? 0) + producto.cantidad
    );
  }

  const productosDB = await tx.producto.findMany({
    where: { id: { in: Array.from(requeridos.keys()) } },
    select: { id: true, nombre: true, stock: true },
  });

  const stockPorProducto = new Map(productosDB.map((producto) => [producto.id, producto]));

  for (const [productoId, cantidad] of requeridos.entries()) {
    const producto = stockPorProducto.get(productoId);
    if (!producto) {
      throw new Error("Uno de los productos seleccionados no existe");
    }
    if (cantidad > producto.stock) {
      throw new Error(
        `No puede usar más de ${producto.stock} unidades de ${producto.nombre}. Solicitado: ${cantidad}`
      );
    }
  }
}

/**
 * Obtiene la consulta de una cita por ID de cita
 */
export async function getConsultaByCitaId(citaId: string): Promise<Consulta | null> {
  try {
    const r = await prisma.consulta.findFirst({
      where: await tenantWhere<Prisma.ConsultaWhereInput>({ citaId }),
      include: {
        detalles: { include: { servicio: true } },
        productos: { include: { producto: true } },
        cita: {
          include: {
            paciente: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                identidad: true,
              },
            },
            medico: {
              select: {
                idEmpleado: true,
                empleado: {
                  select: {
                    nombre: true,
                    apellido: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!r) return null;

    return {
      id: r.id,
      citaId: r.citaId,
      fechaConsulta: r.fechaConsulta ? new Date(r.fechaConsulta) : null,
      diagnostico: r.diagnostico,
      notas: r.notas,
      observacionesClinicas: r.observacionesClinicas,
      piezasTratadas: parsePiezasTratadas(r.piezasTratadas),
      odontogramaDetalle: parseOdontogramaDetalle(r.odontogramaDetalle),
      total: Number(r.total),
      descuento: r.descuento !== null ? Number(r.descuento) : null,
      seguimientoId: r.seguimientoId ?? null,
      financiamientoId: r.financiamientoId ?? null,
      promocionId: r.promocionId ?? null,
      servicios: r.detalles.map((detalle) => ({
        id: detalle.id,
        servicioId: detalle.servicioId,
        precioAplicado: Number(detalle.precioAplicado),
        cantidad: detalle.cantidad,
        servicioNombre: detalle.servicio.nombre,
      })),
      productos: r.productos.map((producto) => ({
        id: producto.id,
        productoId: producto.productoId,
        cantidad: producto.cantidad,
        precioUnitarioAplicado: Number(producto.precioUnitarioAplicado ?? 0),
        productoNombre: producto.producto.nombre,
      })),
      cita: {
        id: r.cita.id,
        fechaHora: new Date(r.cita.fechaHora),
        motivo: r.cita.motivo,
        paciente: r.cita.paciente,
        medico: r.cita.medico,
      },
    };
  } catch (error) {
    console.error(`Error al obtener consulta de cita ${citaId}:`, error);
    return null;
  }
}

/**
 * Obtiene una consulta por ID
 */
export async function getConsultaById(id: string): Promise<Consulta | null> {
  try {
    const r = await prisma.consulta.findFirst({
      where: await tenantWhere<Prisma.ConsultaWhereInput>({ id }),
      include: {
        detalles: { include: { servicio: true } },
        productos: { include: { producto: true } },
        cita: {
          include: {
            paciente: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                identidad: true,
              },
            },
            medico: {
              select: {
                idEmpleado: true,
                empleado: {
                  select: {
                    nombre: true,
                    apellido: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!r) return null;

    return {
      id: r.id,
      citaId: r.citaId,
      fechaConsulta: r.fechaConsulta ? new Date(r.fechaConsulta) : null,
      diagnostico: r.diagnostico,
      notas: r.notas,
      observacionesClinicas: r.observacionesClinicas,
      piezasTratadas: parsePiezasTratadas(r.piezasTratadas),
      odontogramaDetalle: parseOdontogramaDetalle(r.odontogramaDetalle),
      total: Number(r.total),
      descuento: r.descuento !== null ? Number(r.descuento) : null,
      seguimientoId: r.seguimientoId ?? null,
      financiamientoId: r.financiamientoId ?? null,
      promocionId: r.promocionId ?? null,
      servicios: r.detalles.map((detalle) => ({
        id: detalle.id,
        servicioId: detalle.servicioId,
        precioAplicado: Number(detalle.precioAplicado),
        cantidad: detalle.cantidad,
        servicioNombre: detalle.servicio.nombre,
      })),
      productos: r.productos.map((producto) => ({
        id: producto.id,
        productoId: producto.productoId,
        cantidad: producto.cantidad,
        precioUnitarioAplicado: Number(producto.precioUnitarioAplicado ?? 0),
        productoNombre: producto.producto.nombre,
      })),
      cita: {
        id: r.cita.id,
        fechaHora: new Date(r.cita.fechaHora),
        motivo: r.cita.motivo,
        paciente: r.cita.paciente,
        medico: r.cita.medico,
      },
    };
  } catch (error) {
    console.error(`Error al obtener consulta con ID ${id}:`, error);
    return null;
  }
}

/**
 * Crea o actualiza una consulta
 */
export async function upsertConsulta(
  data: Consulta
): Promise<{ success: true; data: Consulta } | { success: false; error: string }> {
  try {
  await requirePermission("editar_citas", "crear_citas");
    const validatedData = ConsultaSchema.parse(data);
    const { tenantId } = await getTenantContext();
    const cita = await prisma.cita.findFirst({
      where: await tenantWhere<Prisma.CitaWhereInput>({ id: validatedData.citaId }),
      select: { pacienteId: true },
    });

    if (!cita) {
      return { success: false, error: "La cita no existe" };
    }

    const totalServicios =
      validatedData.servicios?.reduce(
        (acc, servicio) => acc + servicio.precioAplicado * servicio.cantidad,
        0
      ) ?? 0;

    const descuentoPorcentaje = Math.min(Math.max(Number(validatedData.descuento ?? 0), 0), 100);
    let totalConsulta = totalServicios + await calcularTotalProductosVenta(prisma, validatedData.productos ?? []);
    if (validatedData.promocionId) {
      const promocion = await prisma.promocion.findFirst({
        where: await tenantWhere<Prisma.PromocionWhereInput>({
          id: validatedData.promocionId,
          activo: true,
        }),
        select: { precioPromocional: true },
      });
      if (!promocion) {
        return { success: false, error: "La promoción seleccionada no existe o no está disponible" };
      }
      totalConsulta = Number(promocion.precioPromocional);
    }

    const descuentoMonto = totalConsulta * (descuentoPorcentaje / 100);
    totalConsulta = Math.max(totalConsulta - descuentoMonto, 0);

    // Verificar si ya existe una consulta para esta cita
    const existingConsulta = await prisma.consulta.findFirst({
      where: await tenantWhere<Prisma.ConsultaWhereInput>({ citaId: validatedData.citaId }),
    });

    let consultaId: string;

    if (existingConsulta) {
      // Actualizar consulta existente
      await prisma.$transaction(async (tx) => {
        const productosExistentes = await tx.consultaProducto.findMany({
          where: { consultaId: existingConsulta.id },
          select: { productoId: true, cantidad: true },
        });

        await ajustarStockProductosConsulta(
          tx,
          tenantId,
          existingConsulta.id,
          productosExistentes,
          validatedData.productos ?? []
        );

        await tx.consulta.update({
          where: { id: existingConsulta.id },
          data: {
            fechaConsulta: validatedData.fechaConsulta ?? null,
            diagnostico: validatedData.diagnostico,
            notas: validatedData.notas,
            observacionesClinicas: validatedData.observacionesClinicas,
            piezasTratadas: JSON.stringify(validatedData.piezasTratadas ?? []),
            odontogramaDetalle: JSON.stringify(validatedData.odontogramaDetalle ?? []),
            seguimientoId: validatedData.seguimientoId ?? null,
            financiamientoId: validatedData.financiamientoId ?? null,
            promocionId: validatedData.promocionId ?? null,
            total: totalConsulta,
            descuento: descuentoPorcentaje,
          },
        });
        await tx.consultaServicio.deleteMany({ where: { consultaId: existingConsulta.id } });
        await tx.consultaProducto.deleteMany({ where: { consultaId: existingConsulta.id } });
        if (validatedData.servicios?.length) {
          await tx.consultaServicio.createMany({
            data: validatedData.servicios.map((servicio) => ({
              id: randomUUID(),
              tenantId,
              consultaId: existingConsulta.id,
              servicioId: servicio.servicioId,
              precioAplicado: servicio.precioAplicado,
              cantidad: servicio.cantidad,
            })),
          });
        }
        if (validatedData.productos?.length) {
          const productosDB = await tx.producto.findMany({
            where: { id: { in: validatedData.productos.map((p) => p.productoId) } },
            select: { id: true, tipo: true, precioVenta: true },
          });
          const precioProductoMap = new Map(productosDB.map((p) => [p.id, p]));
          await tx.consultaProducto.createMany({
            data: validatedData.productos.map((producto) => ({
              id: randomUUID(),
              tenantId,
              consultaId: existingConsulta.id,
              productoId: producto.productoId,
              cantidad: producto.cantidad,
              precioUnitarioAplicado:
                precioProductoMap.get(producto.productoId)?.tipo === "VENTA"
                  ? Number(precioProductoMap.get(producto.productoId)?.precioVenta ?? 0)
                  : 0,
            })),
          });
        }

        if (validatedData.seguimientoId) {
          const seguimiento = await tx.seguimiento.findUnique({
            where: { id: validatedData.seguimientoId },
            select: { id: true, pacienteId: true, etapa: { select: { planId: true } } },
          });
          if (!seguimiento || seguimiento.pacienteId !== cita.pacienteId) {
            throw new Error("El seguimiento seleccionado no pertenece al paciente");
          }
          await tx.seguimiento.update({
            where: { id: validatedData.seguimientoId },
            data: {
              estado: "REALIZADO",
              fechaRealizada: new Date(),
              citaId: validatedData.citaId,
            },
          });
        }
      });
      consultaId = existingConsulta.id;
    } else {
      // Crear nueva consulta
      consultaId = randomUUID();
      await prisma.$transaction(async (tx) => {
        await validarStockDisponible(tx, validatedData.productos ?? []);

        await tx.consulta.create({
          data: await withTenantData({
            id: consultaId,
            citaId: validatedData.citaId,
            fechaConsulta: validatedData.fechaConsulta ?? null,
            diagnostico: validatedData.diagnostico,
            notas: validatedData.notas,
            observacionesClinicas: validatedData.observacionesClinicas,
            piezasTratadas: JSON.stringify(validatedData.piezasTratadas ?? []),
            odontogramaDetalle: JSON.stringify(validatedData.odontogramaDetalle ?? []),
            seguimientoId: validatedData.seguimientoId ?? null,
            financiamientoId: validatedData.financiamientoId ?? null,
            promocionId: validatedData.promocionId ?? null,
            total: totalConsulta,
            descuento: descuentoPorcentaje,
            detalles: validatedData.servicios?.length
              ? {
                  create: validatedData.servicios.map((servicio) => ({
                    id: randomUUID(),
                    tenantId,
                    servicioId: servicio.servicioId,
                    precioAplicado: servicio.precioAplicado,
                    cantidad: servicio.cantidad,
                  })),
                }
              : undefined,
            productos: validatedData.productos?.length
              ? {
                  create: validatedData.productos.map((producto) => ({
                    id: randomUUID(),
                    tenantId,
                    productoId: producto.productoId,
                    cantidad: producto.cantidad,
                    precioUnitarioAplicado: producto.precioUnitarioAplicado ?? 0,
                  })),
                }
              : undefined,
          }),
        });

        await ajustarStockProductosConsulta(
          tx,
          tenantId,
          consultaId,
          [],
          validatedData.productos ?? []
        );

        // Actualizar el estado de la cita a "atendida"
        await tx.cita.update({
          where: { id: validatedData.citaId },
          data: { estado: "atendida" },
        });

        if (validatedData.seguimientoId) {
          const seguimiento = await tx.seguimiento.findUnique({
            where: { id: validatedData.seguimientoId },
            select: { id: true, pacienteId: true, etapa: { select: { planId: true } } },
          });
          if (!seguimiento || seguimiento.pacienteId !== cita.pacienteId) {
            throw new Error("El seguimiento seleccionado no pertenece al paciente");
          }
          await tx.seguimiento.update({
            where: { id: validatedData.seguimientoId },
            data: {
              estado: "REALIZADO",
              fechaRealizada: new Date(),
              citaId: validatedData.citaId,
            },
          });
        }
      });
    }

    await createAuditLog({
      accion: existingConsulta ? "MODIFICAR" : "CREAR",
      entidad: "Consulta",
      entidadId: consultaId,
      resumen: existingConsulta ? `Consulta modificada: ${consultaId}` : `Consulta creada: ${consultaId}`,
      detalle: "Consulta guardada desde la atención de cita, incluyendo productos y servicios registrados.",
      valoresAntes: existingConsulta,
      valoresDespues: { ...validatedData, id: consultaId },
      metadata: { citaId: validatedData.citaId, productos: validatedData.productos ?? [] },
    });

    // Obtener la consulta actualizada
    const consulta = await getConsultaById(consultaId);

    revalidatePath("/citas");
    revalidatePath(`/citas/${validatedData.citaId}/consulta`);
    revalidatePath("/planes-tratamiento");

    return { success: true, data: consulta! };
  } catch (error) {
    console.error("Error al guardar consulta:", error);
    if (error instanceof Error) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Error desconocido al guardar consulta" };
  }
}

export async function finalizarConsulta(
  data: Consulta
): Promise<
  | { success: true; data: { consultaId: string; ordenId: string } }
  | { success: false; error: string }
> {
  try {
  await requirePermission("editar_citas", "crear_citas");
    const validatedData = ConsultaSchema.parse(data);
    const { tenantId } = await getTenantContext();
    const cita = await prisma.cita.findFirst({
      where: await tenantWhere<Prisma.CitaWhereInput>({ id: validatedData.citaId }),
      select: { id: true, pacienteId: true },
    });

    if (!cita) {
      return { success: false, error: "La cita no existe" };
    }

    let consultaId = validatedData.id;

    const serviciosTotal =
      validatedData.servicios?.reduce(
        (acc, servicio) => acc + servicio.precioAplicado * servicio.cantidad,
        0
      ) ?? 0;

    const descuentoPorcentaje = Math.min(Math.max(Number(validatedData.descuento ?? 0), 0), 100);
    let totalPromocion: number | null = null;
    if (validatedData.promocionId) {
      const promocion = await prisma.promocion.findFirst({
        where: await tenantWhere<Prisma.PromocionWhereInput>({
          id: validatedData.promocionId,
          activo: true,
        }),
        select: { precioPromocional: true },
      });
      if (!promocion) {
        return { success: false, error: "La promoción seleccionada no existe o no está disponible" };
      }
      totalPromocion = Number(promocion.precioPromocional);
    }

    const result = await prisma.$transaction(async (tx) => {
      const totalProductosVenta = await calcularTotalProductosVenta(tx, validatedData.productos ?? []);
      const baseTotal = (totalPromocion ?? serviciosTotal) + totalProductosVenta;
      const descuentoMonto = baseTotal * (descuentoPorcentaje / 100);
      const totalCalculado = Math.max(baseTotal - descuentoMonto, 0);

      let productosExistentes: { productoId: string; cantidad: number }[] = [];
      if (consultaId) {
        productosExistentes = await tx.consultaProducto.findMany({
          where: { consultaId },
          select: { productoId: true, cantidad: true },
        });
        await tx.consulta.update({
          where: { id: consultaId },
          data: {
            fechaConsulta: validatedData.fechaConsulta ?? null,
            diagnostico: validatedData.diagnostico,
            notas: validatedData.notas,
            observacionesClinicas: validatedData.observacionesClinicas,
            piezasTratadas: JSON.stringify(validatedData.piezasTratadas ?? []),
            odontogramaDetalle: JSON.stringify(validatedData.odontogramaDetalle ?? []),
            seguimientoId: validatedData.seguimientoId ?? null,
            financiamientoId: validatedData.financiamientoId ?? null,
            promocionId: validatedData.promocionId ?? null,
            total: totalCalculado,
            descuento: descuentoPorcentaje,
          },
        });
        await tx.consultaServicio.deleteMany({ where: { consultaId } });
        await tx.consultaProducto.deleteMany({ where: { consultaId } });
      } else {
        consultaId = randomUUID();
        await tx.consulta.create({
          data: await withTenantData({
            id: consultaId,
            citaId: validatedData.citaId,
            fechaConsulta: validatedData.fechaConsulta ?? null,
            diagnostico: validatedData.diagnostico,
            notas: validatedData.notas,
            observacionesClinicas: validatedData.observacionesClinicas,
            piezasTratadas: JSON.stringify(validatedData.piezasTratadas ?? []),
            odontogramaDetalle: JSON.stringify(validatedData.odontogramaDetalle ?? []),
            seguimientoId: validatedData.seguimientoId ?? null,
            financiamientoId: validatedData.financiamientoId ?? null,
            promocionId: validatedData.promocionId ?? null,
            total: totalCalculado,
            descuento: descuentoPorcentaje,
          }),
        });
      }

      if (validatedData.servicios?.length) {
        await tx.consultaServicio.createMany({
          data: validatedData.servicios.map((servicio) => ({
            id: randomUUID(),
            tenantId,
            consultaId: consultaId!,
            servicioId: servicio.servicioId,
            precioAplicado: servicio.precioAplicado,
            cantidad: servicio.cantidad,
          })),
        });
      }
      if (validatedData.productos?.length) {
        const productosDB = await tx.producto.findMany({
          where: { id: { in: validatedData.productos.map((p) => p.productoId) } },
          select: { id: true, tipo: true, precioVenta: true },
        });
        const precioProductoMap = new Map(productosDB.map((p) => [p.id, p]));
        await tx.consultaProducto.createMany({
          data: validatedData.productos.map((producto) => ({
            id: randomUUID(),
            tenantId,
            consultaId: consultaId!,
            productoId: producto.productoId,
            cantidad: producto.cantidad,
            precioUnitarioAplicado:
              precioProductoMap.get(producto.productoId)?.tipo === "VENTA"
                ? Number(precioProductoMap.get(producto.productoId)?.precioVenta ?? 0)
                : 0,
          })),
        });
      }

      await ajustarStockProductosConsulta(
        tx,
        tenantId,
        consultaId!,
        productosExistentes,
        validatedData.productos ?? []
      );

      await tx.cita.update({
        where: { id: validatedData.citaId },
        data: { estado: "atendida" },
      });

      let planTratamientoId: string | null = null;
      if (validatedData.seguimientoId) {
        const seguimiento = await tx.seguimiento.findUnique({
          where: { id: validatedData.seguimientoId },
          include: { etapa: true },
        });
        if (!seguimiento || seguimiento.pacienteId !== cita.pacienteId) {
          throw new Error("El seguimiento seleccionado no pertenece al paciente");
        }
        await tx.seguimiento.update({
          where: { id: validatedData.seguimientoId },
          data: {
            estado: "REALIZADO",
            fechaRealizada: new Date(),
            citaId: validatedData.citaId,
          },
        });
        planTratamientoId = seguimiento.etapa.planId;

        const pendientes = await tx.seguimiento.count({
          where: {
            tenantId,
            etapa: { planId: planTratamientoId },
            estado: "PENDIENTE",
          },
        });

        if (pendientes === 0) {
          await tx.planTratamiento.update({
            where: { id: planTratamientoId },
            data: { estado: "COMPLETADO", fechaFin: new Date() },
          });
        }
      }

      const financiamientoId: string | null = validatedData.financiamientoId ?? null;
      let cuotaSeleccionada: { id: string; numero: number; monto: number } | null = null;
      if (financiamientoId) {
        const financiamiento = await tx.financiamiento.findUnique({
          where: { id: financiamientoId },
          select: { pacienteId: true },
        });
        if (!financiamiento || financiamiento.pacienteId !== cita.pacienteId) {
          throw new Error("El financiamiento seleccionado no pertenece al paciente");
        }
        const cuota = await tx.cuotaFinanciamiento.findFirst({
          where: { financiamientoId, pagada: false },
          orderBy: { numero: "asc" },
        });
        if (!cuota) {
          throw new Error("El financiamiento no tiene cuotas pendientes");
        }
        cuotaSeleccionada = { id: cuota.id, numero: cuota.numero, monto: Number(cuota.monto) };
      } else if (totalCalculado <= 0) {
        throw new Error("Debe registrar servicios con monto válido");
      }

      const montoTotal = financiamientoId
        ? cuotaSeleccionada?.monto ?? 0
        : totalCalculado;

      const orden = await tx.ordenDeCobro.create({
        data: await withTenantData({
          id: randomUUID(),
          pacienteId: cita.pacienteId,
          planTratamientoId,
          financiamientoId,
          consultaId: consultaId!,
          monto: montoTotal,
          concepto: financiamientoId
            ? `Consulta #${consultaId!.slice(0, 8)} - Cuota ${cuotaSeleccionada?.numero ?? "pendiente"}`
            : `Consulta #${consultaId!.slice(0, 8)} - ${validatedData.promocionId ? "Promoción" : "Servicios"}`,
          estado: "PENDIENTE",
        }),
      });

      return { consultaId: consultaId!, ordenId: orden.id, planTratamientoId };
    });

    await createAuditLog({
      accion: validatedData.id ? "MODIFICAR" : "CREAR",
      entidad: "Consulta",
      entidadId: result.consultaId,
      resumen: `Consulta finalizada: ${result.consultaId}`,
      detalle: "Consulta finalizada y orden de cobro generada.",
      valoresDespues: { ...validatedData, id: result.consultaId },
      metadata: { citaId: validatedData.citaId, ordenId: result.ordenId, productos: validatedData.productos ?? [] },
    });

    revalidatePath("/citas");
    revalidatePath(`/citas/${validatedData.citaId}/consulta`);
    revalidatePath("/ordenes-cobro");
    revalidatePath(`/pacientes/${cita.pacienteId}/perfil`);
    if (result.planTratamientoId) {
      revalidatePath("/planes-tratamiento");
      revalidatePath(`/planes-tratamiento/${result.planTratamientoId}`);
    }

    return { success: true, data: { consultaId: result.consultaId, ordenId: result.ordenId } };
  } catch (error) {
    console.error("Error al finalizar consulta:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error al finalizar consulta",
    };
  }
}

export async function getServiciosActivos(): Promise<
  { id: string; nombre: string; precioBase: number; duracionMin: number }[]
> {
  try {
    const servicios = await prisma.servicio.findMany({
      where: await tenantWhere<Prisma.ServicioWhereInput>({ activo: true }),
      select: { id: true, nombre: true, precioBase: true, duracionMin: true },
      orderBy: { nombre: "asc" },
    });

    return servicios.map((s) => ({
      id: s.id,
      nombre: s.nombre,
      precioBase: Number(s.precioBase),
      duracionMin: s.duracionMin,
    }));
  } catch (error) {
    console.error("Error al obtener servicios activos:", error);
    return [];
  }
}


export async function getPromocionesActivas(): Promise<
  {
    id: string;
    nombre: string;
    descripcion: string | null;
    precioPromocional: number;
    servicios: { servicioId: string; cantidad: number; precioAplicado: number | null; servicioNombre: string }[];
  }[]
> {
  try {
    const promociones = await prisma.promocion.findMany({
      where: await tenantWhere<Prisma.PromocionWhereInput>({ activo: true }),
      select: {
        id: true,
        nombre: true,
        descripcion: true,
        precioPromocional: true,
        servicios: {
          select: {
            servicioId: true,
            cantidad: true,
            precioAplicado: true,
            servicio: { select: { nombre: true } },
          },
        },
      },
      orderBy: { nombre: "asc" },
    });

    return promociones.map((promocion) => ({
      id: promocion.id,
      nombre: promocion.nombre,
      descripcion: promocion.descripcion,
      precioPromocional: Number(promocion.precioPromocional),
      servicios: promocion.servicios.map((detalle) => ({
        servicioId: detalle.servicioId,
        cantidad: detalle.cantidad,
        precioAplicado: detalle.precioAplicado ? Number(detalle.precioAplicado) : null,
        servicioNombre: detalle.servicio.nombre,
      })),
    }));
  } catch (error) {
    console.error("Error al obtener promociones activas:", error);
    return [];
  }
}

export async function getProductosActivos(): Promise<
  { id: string; nombre: string; unidad: string | null; stock: number; tipo: "CONSUMIBLE" | "VENTA"; precioVenta: number | null }[]
> {
  try {
    const productos = await prisma.producto.findMany({
      where: await tenantWhere<Prisma.ProductoWhereInput>({ activo: true }),
      select: { id: true, nombre: true, unidad: true, stock: true, tipo: true, precioVenta: true },
      orderBy: { nombre: "asc" },
    });

    return productos.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      unidad: p.unidad ?? null,
      stock: p.stock,
      tipo: p.tipo,
      precioVenta: p.precioVenta !== null ? Number(p.precioVenta) : null,
    }));
  } catch (error) {
    console.error("Error al obtener productos activos:", error);
    return [];
  }
}

/**
 * Obtiene los datos de la cita para mostrar en la consulta
 */
export async function getCitaParaConsulta(citaId: string) {
  try {
    const cita = await prisma.cita.findFirst({
      where: await tenantWhere<Prisma.CitaWhereInput>({ id: citaId }),
      include: {
        paciente: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            identidad: true,
            telefono: true,
            correo: true,
            fechaNacimiento: true,
            genero: true,
          },
        },
        medico: {
          select: {
            idEmpleado: true,
            empleado: {
              select: {
                nombre: true,
                apellido: true,
              },
            },
          },
        },
        consultorio: {
          select: {
            id: true,
            nombre: true,
          },
        },
      },
    });

    if (!cita) return null;

    return {
      id: cita.id,
      fechaHora: new Date(cita.fechaHora),
      estado: cita.estado,
      motivo: cita.motivo,
      observacion: cita.observacion,
      paciente: cita.paciente,
      medico: cita.medico,
      consultorio: cita.consultorio,
    };
  } catch (error) {
    console.error(`Error al obtener cita ${citaId}:`, error);
    return null;
  }
}

export async function getArchivosConsulta(consultaId: string) {
  return prisma.consultaArchivo.findMany({
    where: await tenantWhere<Prisma.ConsultaArchivoWhereInput>({ consultaId }),
    orderBy: { createAt: "desc" },
  });
}

export async function registrarArchivoConsulta(input: { ownerId: string; nombre: string; key: string; mimeType?: string; size?: number }) {
  try {
  await requirePermission("editar_citas", "crear_citas");
    const { tenantId } = await getTenantContext();
    const consulta = await prisma.consulta.findFirst({ where: await tenantWhere<Prisma.ConsultaWhereInput>({ id: input.ownerId }), select: { id: true } });
    if (!consulta) return { success: false as const, error: "Consulta no encontrada" };
    const archivo = await prisma.consultaArchivo.create({
      data: { id: randomUUID(), tenantId, consultaId: consulta.id, nombre: input.nombre, key: input.key, mimeType: input.mimeType || null, size: input.size ?? null },
    });
    revalidatePath("/citas");
    return { success: true as const, archivo };
  } catch (error) {
    return { success: false as const, error: error instanceof Error ? error.message : "No se pudo registrar el archivo" };
  }
}

export async function eliminarArchivoConsulta(id: string) {
  try {
  await requirePermission("editar_citas", "crear_citas");
    const archivo = await prisma.consultaArchivo.findFirst({ where: await tenantWhere<Prisma.ConsultaArchivoWhereInput>({ id }) });
    if (!archivo) return { success: false as const, error: "Archivo no encontrado" };
    await deleteTenantFileFromS3(archivo.key);
    await prisma.consultaArchivo.delete({ where: { id: archivo.id } });
    revalidatePath("/citas");
    return { success: true as const };
  } catch (error) {
    return { success: false as const, error: error instanceof Error ? error.message : "No se pudo eliminar el archivo" };
  }
}
