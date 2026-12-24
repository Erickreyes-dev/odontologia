"use server";

import { requirePermission } from "@/lib/authz";
import { deleteTenantFileFromS3, esArchivoDeClinica } from "@/lib/s3";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import type * as z from "zod";
import { Consulta, ConsultaSchema } from "./schema";
import { recalcularHonorarios } from "@/lib/accounting/honorarios";
import { aCentavos, bloquearFinanciamiento, cuotasSinOrden } from "@/lib/cobros";
import { diaEnZona, sumarMeses } from "@/lib/fecha-clinica";
import { mensajeDeError } from "@/lib/mensaje-error";
import { promocionVigente } from "@/lib/promociones";
import { leerSignos, SIGNOS } from "@/lib/signos-vitales";
import { tenantWhere } from "@/lib/tenant-query";
import { getTenantContext } from "@/lib/tenant";
import { Prisma } from "@/lib/generated/prisma";
import { createAuditLog } from "@/lib/audit-log";
import { getZonaClinica } from "@/lib/zona-clinica";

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

  // Siempre en el mismo orden, para que dos consultas con los mismos productos no se esperen entre sí.
  const productosIds = Array.from(stockAjustes.keys()).sort();
  const productosDB = await tx.producto.findMany({
    where: { tenantId, id: { in: productosIds } },
    select: { id: true, stock: true, nombre: true },
  });
  const stockMap = new Map(productosDB.map((producto) => [producto.id, producto]));

  for (const productoId of productosIds) {
    const delta = stockAjustes.get(productoId) ?? 0;
    const productoDB = stockMap.get(productoId);
    if (!productoDB) throw new Error("Uno de los productos seleccionados no existe");

    // La existencia se comprueba al rebajar, para que dos consultas a la vez no dejen el inventario en negativo.
    const { count } = await tx.producto.updateMany({
      where: { id: productoId, tenantId, ...(delta > 0 && { stock: { gte: delta } }) },
      data: { stock: { increment: -delta } },
    });
    if (count === 0) throw new Error(`No hay suficiente ${productoDB.nombre} en inventario. Disponible: ${productoDB.stock}`);
    const actualizado = await tx.producto.findUniqueOrThrow({ where: { id: productoId }, select: { stock: true } });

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

/**
 * Obtiene la consulta de una cita por ID de cita
 */
export async function getConsultaByCitaId(citaId: string): Promise<Consulta | null> {
  await requirePermission("ver_citas");
  try {
    const r = await prisma.consulta.findFirst({
      where: await tenantWhere<Prisma.ConsultaWhereInput>({ citaId }),
      include: {
        detalles: { include: { servicio: true } },
        productos: { include: { producto: true } },
        diagnosticos: { select: { codigo: true, nombre: true }, orderBy: { orden: "asc" } },
        cita: {
          include: {
            control: { select: { dia: true, motivo: true } },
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
      motivoConsulta: r.motivoConsulta,
      enfermedadActual: r.enfermedadActual,
      diagnostico: r.diagnostico,
      diagnosticos: r.diagnosticos,
      control: r.cita.control ? { dia: r.cita.control.dia.toISOString().slice(0, 10), motivo: r.cita.control.motivo } : null,
      notas: r.notas,
      observacionesClinicas: r.observacionesClinicas,
      examenFisico: r.examenFisico,
      ...leerSignos(r),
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
  await requirePermission("ver_citas");
  try {
    const r = await prisma.consulta.findFirst({
      where: await tenantWhere<Prisma.ConsultaWhereInput>({ id }),
      include: {
        detalles: { include: { servicio: true } },
        productos: { include: { producto: true } },
        diagnosticos: { select: { codigo: true, nombre: true }, orderBy: { orden: "asc" } },
        cita: {
          include: {
            control: { select: { dia: true, motivo: true } },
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
      motivoConsulta: r.motivoConsulta,
      enfermedadActual: r.enfermedadActual,
      diagnostico: r.diagnostico,
      diagnosticos: r.diagnosticos,
      control: r.cita.control ? { dia: r.cita.control.dia.toISOString().slice(0, 10), motivo: r.cita.control.motivo } : null,
      notas: r.notas,
      observacionesClinicas: r.observacionesClinicas,
      examenFisico: r.examenFisico,
      ...leerSignos(r),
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

type DatosConsulta = z.output<typeof ConsultaSchema>;

/**
 * Único lugar donde se guarda una consulta, con todo lo que cambia en otros módulos: productos (inventario), cita
 * (agenda) y seguimiento (plan de tratamiento). Se usa dentro de una transacción: o se guarda todo, o nada.
 */
async function guardarConsultaEnTx(tx: Prisma.TransactionClient, datos: DatosConsulta, finalizar: boolean) {
  // Dos guardados a la vez se atienden uno por uno, para no rebajar el inventario ni generar el cobro dos veces.
  const { tenantId } = await getTenantContext();
  await tx.$queryRaw`SELECT id FROM Cita WHERE id = ${datos.citaId} AND tenantId = ${tenantId} FOR UPDATE`;
  if (finalizar && datos.financiamientoId) await bloquearFinanciamiento(tx, datos.financiamientoId);
  const cita = await tx.cita.findFirst({ where: { id: datos.citaId, tenantId }, select: { id: true, pacienteId: true, medicoId: true, fechaHora: true } });
  if (!cita) throw new Error("La cita no existe");

  // La consulta se busca por la cita y la clínica, nunca por el id que manda la pantalla.
  const previa = await tx.consulta.findUnique({ where: { citaId: cita.id }, include: { productos: { select: { productoId: true, cantidad: true } } } });
  const servicios = datos.servicios ?? [];
  const productos = datos.productos ?? [];

  const serviciosIds = [...new Set(servicios.map((servicio) => servicio.servicioId))];
  if ((await tx.servicio.count({ where: { tenantId, id: { in: serviciosIds } } })) !== serviciosIds.length) {
    throw new Error("Uno de los servicios seleccionados no existe");
  }
  const productosDB = await tx.producto.findMany({
    where: { tenantId, id: { in: productos.map((producto) => producto.productoId) } },
    select: { id: true, tipo: true, precioVenta: true },
  });
  const precios = new Map(productosDB.map((producto) => [producto.id, producto.tipo === "VENTA" ? Number(producto.precioVenta ?? 0) : 0]));
  if (productos.some((producto) => !precios.has(producto.productoId))) throw new Error("Uno de los productos seleccionados no existe");

  let totalServicios = servicios.reduce((total, servicio) => total + servicio.precioAplicado * servicio.cantidad, 0);
  if (datos.promocionId) {
    // Una promoción que ya estaba en la consulta se respeta aunque después se desactive o termine.
    const promocion = await tx.promocion.findFirst({
      where: { id: datos.promocionId, tenantId, ...(previa?.promocionId !== datos.promocionId && promocionVigente()) },
      select: { precioPromocional: true },
    });
    if (!promocion) throw new Error("La promoción seleccionada no existe o no está disponible");
    // La promoción cubre los servicios; los productos vendidos se suman aparte.
    totalServicios = Number(promocion.precioPromocional);
  }
  if (datos.financiamientoId) {
    const financiamiento = await tx.financiamiento.findFirst({ where: { id: datos.financiamientoId, tenantId, pacienteId: cita.pacienteId }, select: { id: true } });
    if (!financiamiento) throw new Error("El financiamiento seleccionado no pertenece al paciente");
  }

  const totalProductos = productos.reduce((total, producto) => total + (precios.get(producto.productoId) ?? 0) * producto.cantidad, 0);
  const descuento = Math.min(Math.max(Number(datos.descuento ?? 0), 0), 100);
  const total = Math.round((totalServicios + totalProductos) * (1 - descuento / 100) * 100) / 100;

  const campos = {
    fechaConsulta: datos.fechaConsulta ?? null,
    motivoConsulta: datos.motivoConsulta || null,
    enfermedadActual: datos.enfermedadActual?.trim() || null,
    diagnostico: datos.diagnostico,
    notas: datos.notas,
    observacionesClinicas: datos.observacionesClinicas,
    examenFisico: datos.examenFisico?.trim() || null,
    ...Object.fromEntries(SIGNOS.map((campo) => [campo, datos[campo] ?? null])),
    piezasTratadas: JSON.stringify(datos.piezasTratadas ?? []),
    odontogramaDetalle: JSON.stringify(datos.odontogramaDetalle ?? []),
    seguimientoId: datos.seguimientoId || null,
    financiamientoId: datos.financiamientoId || null,
    promocionId: datos.promocionId || null,
    total,
    descuento,
  };
  const consultaId = previa?.id ?? randomUUID();
  if (previa) {
    await tx.consulta.update({ where: { id: consultaId }, data: campos });
    await tx.consultaServicio.deleteMany({ where: { consultaId } });
    await tx.consultaProducto.deleteMany({ where: { consultaId } });
  } else {
    await tx.consulta.create({ data: { id: consultaId, tenantId, citaId: cita.id, ...campos } });
  }
  await tx.consultaServicio.createMany({
    data: servicios.map(({ servicioId, precioAplicado, cantidad }) => ({ id: randomUUID(), tenantId, consultaId, servicioId, precioAplicado, cantidad })),
  });
  await tx.consultaProducto.createMany({
    data: productos.map(({ productoId, cantidad }) => ({ id: randomUUID(), tenantId, consultaId, productoId, cantidad, precioUnitarioAplicado: precios.get(productoId) ?? 0 })),
  });

  if (datos.diagnosticos) {
    const diagnosticos = [...new Map(datos.diagnosticos.map((diagnostico) => [diagnostico.codigo, diagnostico])).values()];
    await tx.consultaDiagnostico.deleteMany({ where: { consultaId } });
    await tx.consultaDiagnostico.createMany({ data: diagnosticos.map(({ codigo, nombre }, orden) => ({ id: randomUUID(), tenantId, consultaId, codigo, nombre, orden })) });
  }
  if (datos.control !== undefined) await guardarControl(tx, tenantId, cita, datos.control);

  await ajustarStockProductosConsulta(tx, tenantId, consultaId, previa?.productos ?? [], productos);
  // Los honorarios dependen de los servicios, y una consulta nueva puede cubrirse con cuotas ya pagadas.
  if (previa || campos.financiamientoId) await recalcularHonorarios(tx, tenantId, { consultaId, financiamientoId: campos.financiamientoId });
  if (!previa || finalizar) await tx.cita.update({ where: { id: cita.id }, data: { estado: "atendida" } });

  const planTratamientoId = campos.seguimientoId ? await completarSeguimiento(tx, tenantId, campos.seguimientoId, cita, finalizar) : null;

  return { tenantId, consultaId, previa, total, pacienteId: cita.pacienteId, planTratamientoId };
}

/** El próximo control de esta visita. Solo se toca si cambió: guardar otra vez no reabre uno que ya se quitó de la lista. */
async function guardarControl(tx: Prisma.TransactionClient, tenantId: string, cita: { id: string; pacienteId: string; medicoId: string; fechaHora: Date }, control: NonNullable<DatosConsulta["control"]> | null) {
  const previo = await tx.control.findUnique({ where: { citaId: cita.id } });
  if (!control) {
    if (previo) await tx.control.delete({ where: { id: previo.id } });
    return;
  }
  const dia = new Date(`${control.dia}T00:00:00.000Z`);
  const motivo = control.motivo || null;
  if (previo?.dia.getTime() === dia.getTime() && previo.motivo === motivo) return;
  const visita = diaEnZona(cita.fechaHora, await getZonaClinica());
  if (control.dia <= visita) throw new Error("El próximo control tiene que ser después de esta visita.");
  if (control.dia > sumarMeses(visita, 60)) throw new Error("El próximo control puede ser hasta dentro de 5 años. Revisa la fecha.");
  const datos = { dia, motivo, ...(previo?.dia.getTime() !== dia.getTime() && { cerradoAt: null }) };
  await tx.control.upsert({
    where: { citaId: cita.id },
    create: { id: randomUUID(), tenantId, pacienteId: cita.pacienteId, medicoId: cita.medicoId, citaId: cita.id, ...datos },
    update: datos,
  });
}

/** Marca como realizada la etapa del plan que se atendió. Al finalizar, si ya no queda ninguna, completa el plan. */
async function completarSeguimiento(tx: Prisma.TransactionClient, tenantId: string, seguimientoId: string, cita: { id: string; pacienteId: string }, finalizar: boolean) {
  const seguimiento = await tx.seguimiento.findFirst({
    where: { id: seguimientoId, tenantId, pacienteId: cita.pacienteId },
    select: { fechaRealizada: true, etapa: { select: { planId: true } } },
  });
  if (!seguimiento) throw new Error("El seguimiento seleccionado no pertenece al paciente");
  const { planId } = seguimiento.etapa;
  await tx.seguimiento.update({
    where: { id: seguimientoId },
    // Guardar otra vez la consulta no cambia el día en que se realizó.
    data: { estado: "REALIZADO", fechaRealizada: seguimiento.fechaRealizada ?? new Date(), citaId: cita.id },
  });
  if (finalizar && (await tx.seguimiento.count({ where: { tenantId, etapa: { planId }, estado: "PENDIENTE" } })) === 0) {
    await tx.planTratamiento.updateMany({ where: { id: planId, tenantId, estado: "ACTIVO" }, data: { estado: "COMPLETADO", fechaFin: new Date() } });
  }
  return planId;
}

/** Pantallas de otros módulos que cambian al guardar una consulta. */
function actualizarPantallas(citaId: string, pacienteId: string, planId: string | null) {
  revalidatePath("/citas");
  revalidatePath(`/citas/${citaId}/consulta`);
  revalidatePath("/inventario");
  revalidatePath("/controles");
  revalidatePath("/diagnosticos");
  revalidatePath(`/pacientes/${pacienteId}/perfil`);
  if (planId) {
    revalidatePath("/planes-tratamiento");
    revalidatePath(`/planes-tratamiento/${planId}`);
  }
}

/** Guarda la consulta para seguir después. No genera cobro. */
export async function upsertConsulta(data: Consulta): Promise<{ success: true; data: Consulta } | { success: false; error: string }> {
  try {
    await requirePermission("editar_citas", "crear_citas");
    const datos = ConsultaSchema.parse(data);
    const { consultaId, previa, pacienteId, planTratamientoId } = await prisma.$transaction((tx) => guardarConsultaEnTx(tx, datos, false));

    await createAuditLog({
      accion: previa ? "MODIFICAR" : "CREAR",
      entidad: "Consulta",
      entidadId: consultaId,
      resumen: `Consulta ${previa ? "modificada" : "creada"}: ${consultaId}`,
      detalle: "Consulta guardada desde la atención de cita, incluyendo productos y servicios registrados.",
      valoresAntes: previa,
      valoresDespues: { ...datos, id: consultaId },
      metadata: { citaId: datos.citaId, productos: datos.productos ?? [] },
    });

    actualizarPantallas(datos.citaId, pacienteId, planTratamientoId);
    const consulta = await getConsultaById(consultaId);
    return { success: true, data: consulta ?? { ...datos, id: consultaId } };
  } catch (error) {
    console.error("Error al guardar consulta:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo guardar la consulta. Intenta de nuevo.") };
  }
}

/** Guarda la consulta y genera su orden de cobro. */
export async function finalizarConsulta(
  data: Consulta
): Promise<{ success: true; data: { consultaId: string; ordenId: string } } | { success: false; error: string }> {
  try {
    await requirePermission("editar_citas", "crear_citas");
    const datos = ConsultaSchema.parse(data);

    const result = await prisma.$transaction(async (tx) => {
      const guardada = await guardarConsultaEnTx(tx, datos, true);
      const { tenantId } = guardada;
      const financiamientoId = datos.financiamientoId || null;
      const referencia = `Consulta #${guardada.consultaId.slice(0, 8)}`;
      let monto = guardada.total;
      let concepto = `${referencia} - ${datos.promocionId ? "Promoción" : "Servicios"}`;

      if (financiamientoId) {
        const [cuotas, ordenes] = await Promise.all([
          tx.cuotaFinanciamiento.findMany({ where: { financiamientoId, tenantId, pagada: false }, select: { numero: true, monto: true } }),
          tx.ordenDeCobro.findMany({ where: { financiamientoId, tenantId, estado: "PENDIENTE", esAnticipo: false }, select: { monto: true } }),
        ]);
        if (!cuotas.length) throw new Error("El financiamiento no tiene cuotas pendientes");
        const [cuota] = cuotasSinOrden(cuotas, ordenes);
        if (!cuota) throw new Error("Las cuotas pendientes de este financiamiento ya tienen una orden de cobro. Búscala en Cobros.");
        monto = Number(cuota.monto);
        concepto = `${referencia} - Cuota ${cuota.numero}`;
      } else {
        if (monto <= 0) throw new Error("Debe registrar servicios con monto válido");
        // Si la consulta ya tiene órdenes, la nueva cobra solo lo que se agregó después.
        const previas = await tx.ordenDeCobro.findMany({ where: { consultaId: guardada.consultaId, tenantId, financiamientoId: null, estado: { not: "ANULADA" } }, select: { monto: true } });
        const ordenado = previas.reduce((total, orden) => total + aCentavos(orden.monto), 0);
        if (ordenado > 0) {
          monto = (aCentavos(guardada.total) - ordenado) / 100;
          if (monto <= 0) throw new Error("Esta consulta ya tiene orden de cobro por todo su total. Agrega un servicio nuevo, o anula la orden anterior para cobrarla de nuevo.");
          concepto = `${referencia} - Servicios agregados`;
        }
      }

      const orden = await tx.ordenDeCobro.create({
        data: {
          id: randomUUID(),
          tenantId,
          pacienteId: guardada.pacienteId,
          planTratamientoId: guardada.planTratamientoId,
          financiamientoId,
          consultaId: guardada.consultaId,
          monto,
          concepto,
          estado: "PENDIENTE",
        },
      });
      return { ...guardada, ordenId: orden.id };
    });

    await createAuditLog({
      accion: result.previa ? "MODIFICAR" : "CREAR",
      entidad: "Consulta",
      entidadId: result.consultaId,
      resumen: `Consulta finalizada: ${result.consultaId}`,
      detalle: "Consulta finalizada y orden de cobro generada.",
      valoresAntes: result.previa,
      valoresDespues: { ...datos, id: result.consultaId },
      metadata: { citaId: datos.citaId, ordenId: result.ordenId, productos: datos.productos ?? [] },
    });

    actualizarPantallas(datos.citaId, result.pacienteId, result.planTratamientoId);
    revalidatePath("/pagos");
    return { success: true, data: { consultaId: result.consultaId, ordenId: result.ordenId } };
  } catch (error) {
    console.error("Error al finalizar consulta:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo finalizar la consulta. Intenta de nuevo.") };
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


/** Promociones vigentes. La que ya tenía la consulta se incluye aunque haya terminado. */
export async function getPromocionesActivas(actualId?: string | null): Promise<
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
      where: await tenantWhere<Prisma.PromocionWhereInput>(actualId ? { OR: [promocionVigente(), { id: actualId }] } : promocionVigente()),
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
  await requirePermission("ver_citas");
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
            odontologia: true,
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

/** Los signos vitales de la visita más reciente antes de esta, si se tomaron. */
export async function getSignosAnteriores(pacienteId: string, citaId: string, antesDe: Date) {
  await requirePermission("ver_citas");
  const anterior = await prisma.consulta.findFirst({
    where: await tenantWhere<Prisma.ConsultaWhereInput>({
      citaId: { not: citaId },
      cita: { pacienteId, fechaHora: { lt: antesDe } },
      OR: SIGNOS.map((campo) => ({ [campo]: { not: null } })),
    }),
    select: { ...(Object.fromEntries(SIGNOS.map((campo) => [campo, true])) as Record<(typeof SIGNOS)[number], true>), cita: { select: { fechaHora: true } } },
    orderBy: { cita: { fechaHora: "desc" } },
  });
  return anterior ? { fecha: anterior.cita.fechaHora, signos: leerSignos(anterior) } : null;
}

/** Orden de cobro vigente de una consulta. Las anuladas no cuentan: después de anular se puede volver a cobrar. */
export async function getOrdenActivaConsulta(consultaId: string): Promise<{ id: string; monto: number; estado: "PENDIENTE" | "PAGADA"; ordenado: number } | null> {
  await requirePermission("ver_citas");
  const ordenes = await prisma.ordenDeCobro.findMany({
    where: await tenantWhere<Prisma.OrdenDeCobroWhereInput>({ consultaId, estado: { in: ["PENDIENTE", "PAGADA"] } }),
    select: { id: true, monto: true, estado: true, financiamientoId: true },
    orderBy: { fechaEmision: "desc" },
  });
  const [orden] = ordenes;
  if (!orden) return null;
  const ordenado = ordenes.reduce((total, { monto, financiamientoId }) => total + (financiamientoId ? 0 : aCentavos(monto)), 0) / 100;
  return { id: orden.id, monto: Number(orden.monto), estado: orden.estado === "PAGADA" ? "PAGADA" : "PENDIENTE", ordenado };
}

export async function getArchivosConsulta(consultaId: string) {
  await requirePermission("ver_citas");
  return prisma.consultaArchivo.findMany({
    where: await tenantWhere<Prisma.ConsultaArchivoWhereInput>({ consultaId }),
    orderBy: { createAt: "desc" },
  });
}

export async function registrarArchivoConsulta(input: { ownerId: string; nombre: string; key: string; mimeType?: string; size?: number }) {
  try {
    const session = await requirePermission("editar_citas", "crear_citas");
    const { tenantId } = await getTenantContext();
    if (!esArchivoDeClinica(input.key, { id: tenantId, slug: session.TenantSlug }, ["consultas"])) return { success: false as const, error: "Archivo no válido" };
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
    const session = await requirePermission("editar_citas", "crear_citas");
    const archivo = await prisma.consultaArchivo.findFirst({ where: await tenantWhere<Prisma.ConsultaArchivoWhereInput>({ id }) });
    if (!archivo) return { success: false as const, error: "Archivo no encontrado" };
    // Un registro con la ruta de otra clínica se quita de la lista, pero su archivo no se toca.
    if (esArchivoDeClinica(archivo.key, { id: session.TenantId, slug: session.TenantSlug }, ["consultas"])) await deleteTenantFileFromS3(archivo.key);
    await prisma.consultaArchivo.delete({ where: { id: archivo.id } });
    revalidatePath("/citas");
    return { success: true as const };
  } catch (error) {
    return { success: false as const, error: error instanceof Error ? error.message : "No se pudo eliminar el archivo" };
  }
}
