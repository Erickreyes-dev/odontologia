"use server";

import { requirePermission } from "@/lib/authz";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { MetodoPago, Prisma } from "@/lib/generated/prisma";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { getTenantContext } from "@/lib/tenant";
import { ensureAccountingCatalogs } from "@/lib/accounting/catalogs";
import { esMateriales } from "@/lib/accounting/materiales";
import { calcularEstadoResultados } from "@/lib/accounting/estado-resultados";
import { calcularComision, getPagosPorSincronizar, quitarIngresos, regenerateHonorariosForConsulta, regenerateHonorariosForIngreso, syncIngresoFromPago, totalParaHonorario } from "@/lib/accounting/sync";
import { bloquearOrden } from "@/lib/cobros";
import { mensajeDeError } from "@/lib/mensaje-error";
import { DescripcionEgresoSchema, type EgresoInput, EgresoSchema, EquipoInstrumentoSchema, EstadoResultadosImpuestoSchema, HonorarioEstadoSchema, HonorarioUpdateSchema, IngresoSchema, TipoEgresoSchema, TipoIngresoSchema } from "./schema";

const startOfMonth = (year: number, month: number) => new Date(year, month - 1, 1);
const endOfMonth = (year: number, month: number) => new Date(year, month, 0, 23, 59, 59, 999);
const n = (value: unknown) => Number(value ?? 0);

export async function bootstrapAccountingCatalogs() {
  await requirePermission("ver_contabilidad");
  const { tenantId } = await getTenantContext();
  await ensureAccountingCatalogs(tenantId);
  revalidatePath("/contabilidad");
}

export async function getAccountingCatalogs() {
  await requirePermission("ver_contabilidad", "ver_catalogos_contables");
  const { tenantId } = await getTenantContext();
  await ensureAccountingCatalogs(tenantId);
  const [tenant, tiposIngreso, tiposEgreso, pacientes, medicos, productos, serviciosLaboratorio, equipos, consultasLaboratorio] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        estadoResultadosImpuestoActivo: true,
        estadoResultadosImpuestoNombre: true,
        estadoResultadosImpuestoTasa: true,
      },
    }),
    prisma.tipoIngreso.findMany({ where: await tenantWhere<Prisma.TipoIngresoWhereInput>({ activo: true }), orderBy: { nombre: "asc" } }),
    prisma.tipoEgreso.findMany({ where: await tenantWhere<Prisma.TipoEgresoWhereInput>({ activo: true }), include: { descripciones: { where: { activo: true }, orderBy: { nombre: "asc" } } }, orderBy: { nombre: "asc" } }),
    prisma.paciente.findMany({ where: await tenantWhere<Prisma.PacienteWhereInput>({ activo: true }), orderBy: [{ nombre: "asc" }, { apellido: "asc" }] }),
    prisma.medico.findMany({ where: await tenantWhere<Prisma.MedicoWhereInput>({ activo: true }), include: { empleado: true }, orderBy: { empleado: { nombre: "asc" } } }),
    prisma.producto.findMany({ where: await tenantWhere<Prisma.ProductoWhereInput>({ activo: true }), orderBy: { nombre: "asc" } }),
    prisma.servicio.findMany({ where: await tenantWhere<Prisma.ServicioWhereInput>({ activo: true, requiereLaboratorio: true }), orderBy: { nombre: "asc" } }),
    prisma.equipoInstrumento.findMany({ where: await tenantWhere<Prisma.EquipoInstrumentoWhereInput>({ activo: true }), orderBy: { nombre: "asc" } }),
    prisma.consulta.findMany({
      where: await tenantWhere<Prisma.ConsultaWhereInput>({
        detalles: { some: { servicio: { requiereLaboratorio: true } } },
        honorarioMedicos: { some: { estado: { not: "LIQUIDADO" } } },
      }),
      include: {
        cita: { include: { paciente: true } },
        detalles: { where: { servicio: { requiereLaboratorio: true } }, include: { servicio: true } },
      },
      orderBy: { fechaConsulta: "desc" },
    }),
  ]);
  return {
    tiposIngreso,
    tiposEgreso,
    pacientes,
    medicos,
    productos,
    serviciosLaboratorio,
    equipos,
    consultasLaboratorio,
    impuestoEstadoResultados: {
      activo: tenant?.estadoResultadosImpuestoActivo ?? false,
      nombre: tenant?.estadoResultadosImpuestoNombre ?? "Impuesto ISV",
      tasa: n(tenant?.estadoResultadosImpuestoTasa ?? 15),
    },
  };
}

export async function getIngresos() {
  await requirePermission("ver_contabilidad", "ver_ingresos");
  return prisma.ingreso.findMany({
    where: await tenantWhere<Prisma.IngresoWhereInput>(),
    include: { tipoIngreso: true, paciente: true, medico: { include: { empleado: true } }, consulta: true, pago: true, honorarios: true },
    orderBy: { fecha: "desc" },
  });
}

const PAGOS_POR_LOTE = 100;

/**
 * Pone al día los ingresos con los pagos. Solo escribe los que faltan o cambiaron, cada uno por separado, para que muchos
 * pagos no agoten el tiempo y uno con problemas no detenga a los demás. Atiende un lote; la pantalla la repite si faltan.
 */
export async function syncIngresosFromPagos(): Promise<{ ok: true; hechos: number; fallidos: number; faltan: number } | { ok: false; message: string }> {
  try {
    await requirePermission("ver_ingresos", "crear_ingresos");
    const { tenantId } = await getTenantContext();
    const { tiposIngreso } = await ensureAccountingCatalogs(tenantId);

    const revertidos = await prisma.ingreso.findMany({ where: { tenantId, pago: { estado: "REVERTIDO" } }, select: { id: true }, take: PAGOS_POR_LOTE });
    let hechos = 0;
    let fallidos = 0;
    const intentar = async (tarea: () => Promise<unknown>) => {
      try {
        await tarea();
        hechos++;
      } catch (error) {
        console.error("Error al sincronizar un pago:", error);
        fallidos++;
      }
    };
    for (const { id } of revertidos) await intentar(() => prisma.$transaction((tx) => quitarIngresos(tx, tenantId, [id])));

    const pagos = await getPagosPorSincronizar(tenantId, tiposIngreso);
    const lote = pagos.slice(0, PAGOS_POR_LOTE);
    for (const pago of lote) {
      await intentar(() =>
        prisma.$transaction(async (tx) => {
          await bloquearOrden(tx, pago.ordenCobroId);
          await syncIngresoFromPago(pago.id, tx, tiposIngreso);
        })
      );
    }

    if (hechos) for (const ruta of ["ingresos", "honorarios", "egresos", "estado-resultados"]) revalidatePath(`/contabilidad/${ruta}`);
    const revertidosQueFaltan = await prisma.ingreso.count({ where: { tenantId, pago: { estado: "REVERTIDO" } } });
    return { ok: true, hechos, fallidos, faltan: pagos.length - lote.length + revertidosQueFaltan };
  } catch (error) {
    console.error("Error al sincronizar pagos:", error);
    return { ok: false, message: mensajeDeError(error, "No se pudieron sincronizar los pagos. Intenta de nuevo.") };
  }
}

export async function createIngresoManual(input: unknown) {
  await requirePermission("crear_ingresos");
  const parsed = IngresoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  const data = parsed.data;
  const ingreso = await prisma.ingreso.create({ data: await withTenantData({ id: randomUUID(), ...data, metodoPago: data.metodoPago as MetodoPago | null, origen: "MANUAL", editable: true }) });
  await regenerateHonorariosForIngreso(ingreso.id);
  revalidatePath("/contabilidad/ingresos");
  return { ok: true, ingreso };
}

export async function updateIngreso(id: string, input: unknown) {
  await requirePermission("editar_ingresos");
  const data = IngresoSchema.parse(input);
  const existing = await prisma.ingreso.findFirst({ where: await tenantWhere<Prisma.IngresoWhereInput>({ id }) });
  if (!existing) throw new Error("Ingreso no encontrado");
  const ingreso = await prisma.ingreso.update({ where: { id }, data: { ...data, metodoPago: data.metodoPago as MetodoPago | null } });
  await regenerateHonorariosForIngreso(id);
  revalidatePath("/contabilidad/ingresos");
  revalidatePath("/contabilidad/honorarios");
  return ingreso;
}

export async function deleteIngreso(id: string) {
  await requirePermission("editar_ingresos");
  const existing = await prisma.ingreso.findFirst({ where: await tenantWhere<Prisma.IngresoWhereInput>({ id }) });
  if (!existing) return { ok: false, message: "Ingreso no encontrado" };
  const canDeleteRevertedPayment = existing.origen === "PAGO" && existing.pagoId
    ? await prisma.pago.findFirst({ where: await tenantWhere<Prisma.PagoWhereInput>({ id: existing.pagoId, estado: "REVERTIDO" }), select: { id: true } })
    : null;
  if ((!existing.editable || existing.origen !== "MANUAL") && !canDeleteRevertedPayment) return { ok: false, message: "Solo se pueden eliminar ingresos manuales o pagos anulados." };
  const { tenantId } = await getTenantContext();
  await prisma.$transaction((tx) => quitarIngresos(tx, tenantId, [id]));
  revalidatePath("/contabilidad/egresos");
  revalidatePath("/contabilidad/estado-resultados");
  revalidatePath("/contabilidad/ingresos");
  revalidatePath("/contabilidad/honorarios");
  return { ok: true };
}

export async function createTipoIngreso(input: unknown) {
  await requirePermission("editar_catalogos_contables");
  const parsed = TipoIngresoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  const data = parsed.data;
  const { tenantId } = await getTenantContext();
  const tipo = await prisma.tipoIngreso.upsert({ where: { tenantId_nombre: { tenantId, nombre: data.nombre } }, update: { descripcion: data.descripcion, activo: true }, create: { id: randomUUID(), tenantId, ...data, activo: true } });
  revalidatePath("/contabilidad/catalogos");
  return { ok: true, tipo };
}

export async function getHonorarios() {
  await requirePermission("ver_contabilidad", "ver_honorarios");
  // Actualiza registros creados antes de que el total se obtuviera desde los
  // detalles de la consulta, sin reemplazar el porcentaje que el usuario haya
  // ajustado manualmente para un honorario. Los liquidados no se recalculan: ya se pagaron.
  const honorarios = await prisma.honorarioMedico.findMany({
    where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>({ estado: { not: "LIQUIDADO" } }),
    select: {
      id: true,
      servicioId: true,
      porcentaje: true,
      totalServicio: true,
      comision: true,
      consulta: {
        select: {
          detalles: { select: { servicioId: true, precioAplicado: true, cantidad: true } },
          egresos: { where: { servicioId: { not: null } }, select: { servicioId: true, monto: true } },
        },
      },
    },
  });
  const actualizaciones = honorarios.flatMap((honorario) => {
    if (!honorario.servicioId || !honorario.consulta) return [];
    const totalServicio = totalParaHonorario(honorario.consulta, honorario.servicioId);
    const comision = calcularComision(totalServicio, honorario.porcentaje);

    return n(honorario.totalServicio) === totalServicio && n(honorario.comision) === comision
      ? []
      : [prisma.honorarioMedico.update({ where: { id: honorario.id }, data: { totalServicio, comision } })];
  });
  if (actualizaciones.length) await prisma.$transaction(actualizaciones);

  return prisma.honorarioMedico.findMany({
    where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>(),
    include: { medico: { include: { empleado: true } }, paciente: true, consulta: true, servicio: true, ingreso: { include: { pago: true } } },
    orderBy: { fechaGenerado: "desc" },
  });
}

/** Bloquea el honorario antes de leerlo, para que dos cambios a la vez no registren dos veces el mismo gasto. */
async function bloquearHonorario(tx: Prisma.TransactionClient, tenantId: string, id: string) {
  await tx.$queryRaw`SELECT id FROM HonorarioMedico WHERE id = ${id} AND tenantId = ${tenantId} FOR UPDATE`;
  const honorario = await tx.honorarioMedico.findFirst({ where: { id, tenantId } });
  if (!honorario) throw new Error("Este honorario ya no existe.");
  return honorario;
}

function actualizarPantallasHonorario() {
  for (const ruta of ["honorarios", "egresos", "ingresos", "estado-resultados"]) revalidatePath(`/contabilidad/${ruta}`);
}

/** Cambia el porcentaje de un honorario. Si ya estaba liquidado, su gasto cambia con él. */
export async function updateHonorario(id: string, input: unknown): Promise<{ ok: boolean; message?: string }> {
  await requirePermission("editar_honorarios");
  const parsed = HonorarioUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "El porcentaje debe estar entre 0 y 100, y el comentario no puede pasar de 255 letras." };
  const { porcentaje, comentario } = parsed.data;
  const { tenantId } = await getTenantContext();
  try {
    await prisma.$transaction(async (tx) => {
      const honorario = await bloquearHonorario(tx, tenantId, id);
      // Si solo cambió el comentario, la comisión queda igual: la de un honorario ya pagado puede diferir en centavos de su porcentaje.
      const comision = n(honorario.porcentaje) === porcentaje ? honorario.comision : calcularComision(honorario.totalServicio, porcentaje);
      await tx.honorarioMedico.update({ where: { id }, data: { porcentaje, comision, comentario } });
      if (honorario.estado === "LIQUIDADO") {
        await tx.egreso.updateMany({ where: { tenantId, referenciaTipo: "HONORARIO", referenciaId: id }, data: { monto: comision } });
      }
    });
  } catch (error) {
    console.error(`Error al actualizar honorario ${id}:`, error);
    return { ok: false, message: mensajeDeError(error, "No se pudo guardar el honorario. Intenta de nuevo.") };
  }
  actualizarPantallasHonorario();
  return { ok: true };
}

export async function updateHonorarioEstado(input: unknown): Promise<{ ok: boolean; message?: string }> {
  await requirePermission("liquidar_honorarios");
  const parsed = HonorarioEstadoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  const { id, estado, comentario } = parsed.data;
  const { tenantId } = await getTenantContext();
  try {
    const { tiposEgreso } = await ensureAccountingCatalogs(tenantId);
    const tipo = tiposEgreso.find((t) => t.nombre === "Nómina") ?? tiposEgreso[0];
    await prisma.$transaction(async (tx) => {
      const honorario = await bloquearHonorario(tx, tenantId, id);
      if (honorario.estado === estado) return;
      const fecha = new Date();
      await tx.honorarioMedico.update({ where: { id }, data: { estado, comentario, fechaLiquidado: estado === "LIQUIDADO" ? fecha : null } });
      await tx.egreso.deleteMany({ where: { tenantId, referenciaTipo: "HONORARIO", referenciaId: id } });
      if (estado === "LIQUIDADO") {
        await tx.egreso.create({
          data: {
            id: randomUUID(), tenantId, tipoEgresoId: tipo.id, cantidad: 1, metodoPago: "TRANSFERENCIA", monto: honorario.comision, fecha,
            comentario: comentario ?? "Liquidación automática de honorario médico", esAutomatico: true, referenciaTipo: "HONORARIO", referenciaId: id,
          },
        });
      }
    });
  } catch (error) {
    console.error(`Error al cambiar el estado del honorario ${id}:`, error);
    return { ok: false, message: mensajeDeError(error, "No se pudo cambiar el honorario. Intenta de nuevo.") };
  }
  actualizarPantallasHonorario();
  return { ok: true };
}

export async function getEgresos() {
  await requirePermission("ver_contabilidad", "ver_egresos");
  return prisma.egreso.findMany({ where: await tenantWhere<Prisma.EgresoWhereInput>(), include: { tipoEgreso: true, descripcionEgreso: true, producto: true, servicio: true, equipo: true }, orderBy: { fecha: "desc" } });
}

async function validateLaboratorioConsulta(tx: Prisma.TransactionClient, data: { tipoEgresoId: string; servicioId?: string | null; consultaId?: string | null }) {
  const tipo = await tx.tipoEgreso.findFirst({ where: await tenantWhere<Prisma.TipoEgresoWhereInput>({ id: data.tipoEgresoId }) });
  if (!tipo) throw new Error("Tipo de egreso no válido");

  if (tipo.nombre !== "Laboratorio") return tipo;
  if (!data.servicioId) throw new Error("Debe seleccionar el servicio de laboratorio.");
  if (!data.consultaId) throw new Error("Debe seleccionar la consulta asociada al servicio de laboratorio.");

  const consulta = await tx.consulta.findFirst({
    where: await tenantWhere<Prisma.ConsultaWhereInput>({
      id: data.consultaId,
      detalles: { some: { servicioId: data.servicioId } },
    }),
    select: { id: true },
  });
  if (!consulta) throw new Error("La consulta seleccionada no contiene el servicio de laboratorio indicado.");

  return tipo;
}

type Movimiento = { productoId: string | null; equipoId: string | null; cantidad: unknown };

/**
 * Lleva al inventario la diferencia entre lo que el gasto sumaba antes y lo que suma ahora (null: no sumaba o deja de sumar).
 * Si ya se usó lo que habría que quitar, no se guarda nada y se explica por qué.
 */
async function moverInventario(tx: Prisma.TransactionClient, antes: Movimiento | null, ahora: Movimiento | null) {
  const productos = new Map<string, number>();
  const equipos = new Map<string, number>();
  for (const [movimiento, signo] of [[antes, -1], [ahora, 1]] as const) {
    if (!movimiento) continue;
    const { productoId, equipoId } = movimiento;
    if (productoId) productos.set(productoId, (productos.get(productoId) ?? 0) + signo * Math.trunc(n(movimiento.cantidad)));
    if (equipoId) equipos.set(equipoId, (equipos.get(equipoId) ?? 0) + signo * n(movimiento.cantidad));
  }

  const noAlcanza = (quitar: number, nombre: string, quedan: unknown, pantalla: string) =>
    new Error(`Habría que quitar ${quitar} de "${nombre}" y solo quedan ${n(quedan)}. Corrige primero la existencia en ${pantalla}.`);

  for (const [id, delta] of [...productos].sort(([a], [b]) => a.localeCompare(b))) {
    if (!delta) continue;
    const { count } = await tx.producto.updateMany({
      where: await tenantWhere<Prisma.ProductoWhereInput>({ id, ...(delta < 0 ? { stock: { gte: -delta } } : {}) }),
      data: { stock: { increment: delta } },
    });
    if (count) continue;
    const producto = await tx.producto.findFirst({ where: await tenantWhere<Prisma.ProductoWhereInput>({ id }) });
    throw producto ? noAlcanza(-delta, producto.nombre, producto.stock, "Inventario") : new Error("El producto no existe en esta clínica.");
  }
  for (const [id, diferencia] of [...equipos].sort(([a], [b]) => a.localeCompare(b))) {
    const delta = Math.round(diferencia * 100) / 100;
    if (!delta) continue;
    const { count } = await tx.equipoInstrumento.updateMany({
      where: await tenantWhere<Prisma.EquipoInstrumentoWhereInput>({ id, ...(delta < 0 ? { cantidad: { gte: -delta } } : {}) }),
      data: { cantidad: { increment: delta } },
    });
    if (count) continue;
    const equipo = await tx.equipoInstrumento.findFirst({ where: await tenantWhere<Prisma.EquipoInstrumentoWhereInput>({ id }) });
    throw equipo ? noAlcanza(-delta, equipo.nombre, equipo.cantidad, "Equipos e instrumentos") : new Error("El equipo no existe en esta clínica.");
  }
}

/** El costo de un equipo es el de su última compra. Si ese costo venía del gasto que cambió, se toma el de la compra más reciente que quede. */
async function corregirCostoEquipo(tx: Prisma.TransactionClient, equipoId: string, montoAnterior: unknown) {
  const equipo = await tx.equipoInstrumento.findFirst({ where: await tenantWhere<Prisma.EquipoInstrumentoWhereInput>({ id: equipoId }) });
  if (!equipo?.costoTotal || n(equipo.costoTotal) !== n(montoAnterior)) return;
  const ultima = await tx.egreso.findFirst({
    where: await tenantWhere<Prisma.EgresoWhereInput>({ equipoId }),
    orderBy: [{ fecha: "desc" }, { createAt: "desc" }],
    select: { monto: true },
  });
  await tx.equipoInstrumento.update({ where: { id: equipoId }, data: { costoTotal: ultima?.monto ?? null } });
}

/** Datos listos para guardar. Si se escribió una descripción nueva, la crea, con su producto o equipo cuando corresponde. */
async function prepararEgreso(tx: Prisma.TransactionClient, data: EgresoInput, anterior?: { tipoEgresoId: string; descripcionManual: string | null; productoId: string | null; equipoId: string | null }) {
  const tipo = await validateLaboratorioConsulta(tx, data);
  const tenantId = tipo.tenantId!;
  const esMaterial = esMateriales(tipo.nombre);
  const esEquipo = tipo.nombre === "Equipos e Instrumentos";
  const servicioId = data.servicioId ?? null;
  let descripcionManual = data.descripcionManual?.trim() || null;
  let descripcionEgresoId = data.descripcionEgresoId ?? null;
  let productoId = esMaterial ? data.productoId ?? null : null;
  let equipoId = esEquipo ? data.equipoId ?? null : null;

  // Al editar, el formulario devuelve el texto anterior: solo cuenta como descripción nueva si cambió.
  const escribioNueva = anterior
    ? descripcionManual !== anterior.descripcionManual || data.tipoEgresoId !== anterior.tipoEgresoId
    : !descripcionEgresoId;

  if (descripcionManual && escribioNueva) {
    const nombre = descripcionManual;
    if (esMaterial) {
      const producto = await tx.producto.upsert({
        where: { tenantId_nombre: { tenantId, nombre } },
        update: { activo: true },
        create: { id: randomUUID(), tenantId, nombre, descripcion: data.comentario, tipo: "CONSUMIBLE", unidad: "unidad", stock: 0, stockMinimo: 0, activo: true },
      });
      productoId = producto.id;
    }
    if (esEquipo) {
      const equipo = await tx.equipoInstrumento.upsert({
        where: { tenantId_nombre: { tenantId, nombre } },
        update: { activo: true },
        create: { id: randomUUID(), tenantId, nombre, descripcion: data.comentario, cantidad: 0, activo: true },
      });
      equipoId = equipo.id;
    }
    const descripcion = await tx.descripcionEgreso.upsert({
      where: { tenantId_tipoEgresoId_nombre: { tenantId, tipoEgresoId: tipo.id, nombre } },
      update: { productoId, servicioId, equipoId, activo: true },
      create: { id: randomUUID(), tenantId, tipoEgresoId: tipo.id, nombre, productoId, servicioId, equipoId, activo: true },
    });
    descripcionEgresoId = descripcion.id;
  } else {
    if (descripcionEgresoId && !(await tx.descripcionEgreso.count({ where: await tenantWhere<Prisma.DescripcionEgresoWhereInput>({ id: descripcionEgresoId }) }))) {
      throw new Error("La descripción elegida no existe en esta clínica.");
    }
    if (productoId && !(await tx.producto.count({ where: await tenantWhere<Prisma.ProductoWhereInput>({ id: productoId }) }))) {
      throw new Error("El producto no existe en esta clínica.");
    }
    if (equipoId && !(await tx.equipoInstrumento.count({ where: await tenantWhere<Prisma.EquipoInstrumentoWhereInput>({ id: equipoId }) }))) {
      throw new Error("El equipo no existe en esta clínica.");
    }
    // Se eligió otro producto o equipo: el texto anterior ya no lo describe.
    if (anterior && (productoId !== anterior.productoId || equipoId !== anterior.equipoId)) descripcionManual = null;
  }

  return {
    tipoEgresoId: tipo.id,
    descripcionEgresoId,
    descripcionManual,
    cantidad: data.cantidad,
    metodoPago: data.metodoPago as MetodoPago,
    monto: data.monto,
    comentario: data.comentario ?? null,
    fecha: data.fecha,
    productoId,
    servicioId,
    equipoId,
    consultaId: data.consultaId ?? null,
  };
}

/** Bloquea el gasto y lo devuelve con lo que sumó al inventario, para que dos cambios a la vez no lo descuenten dos veces. */
async function bloquearEgreso(tx: Prisma.TransactionClient, id: string) {
  const { tenantId } = await getTenantContext();
  await tx.$queryRaw`SELECT id FROM Egreso WHERE id = ${id} AND tenantId = ${tenantId} FOR UPDATE`;
  const egreso = await tx.egreso.findFirst({ where: { id, tenantId }, include: { tipoEgreso: { select: { nombre: true } } } });
  if (!egreso) throw new Error("Este egreso ya no existe.");
  const tipo = egreso.tipoEgreso.nombre;
  const movimiento: Movimiento = {
    productoId: esMateriales(tipo) ? egreso.productoId : null,
    equipoId: tipo === "Equipos e Instrumentos" ? egreso.equipoId : null,
    cantidad: egreso.cantidad,
  };
  return { egreso, movimiento };
}

function actualizarPantallasEgreso() {
  for (const ruta of ["egresos", "estado-resultados", "honorarios", "equipos-instrumentos"]) revalidatePath(`/contabilidad/${ruta}`);
  revalidatePath("/inventario");
}

export async function createEgreso(input: unknown): Promise<{ ok: boolean; message?: string }> {
  await requirePermission("crear_egresos");
  const parsed = EgresoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  try {
    await prisma.$transaction(async (tx) => {
      const datos = await prepararEgreso(tx, parsed.data);
      await moverInventario(tx, null, datos);
      await tx.egreso.create({ data: await withTenantData({ id: randomUUID(), ...datos }) });
      if (datos.equipoId) await tx.equipoInstrumento.update({ where: { id: datos.equipoId }, data: { costoTotal: datos.monto } });
      if (datos.consultaId) await regenerateHonorariosForConsulta(datos.consultaId, tx);
    });
  } catch (error) {
    console.error("Error al crear egreso:", error);
    return { ok: false, message: mensajeDeError(error, "No se pudo guardar el egreso. Intenta de nuevo.") };
  }
  actualizarPantallasEgreso();
  return { ok: true };
}

export async function updateEgreso(id: string, input: unknown): Promise<{ ok: boolean; message?: string }> {
  await requirePermission("editar_egresos");
  const parsed = EgresoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  try {
    await prisma.$transaction(async (tx) => {
      const { egreso: anterior, movimiento } = await bloquearEgreso(tx, id);
      if (anterior.esAutomatico) throw new Error("Los egresos automáticos se modifican desde su origen.");
      const datos = await prepararEgreso(tx, parsed.data, anterior);
      await moverInventario(tx, movimiento, datos);
      await tx.egreso.update({ where: { id }, data: datos });
      if (movimiento.equipoId) await corregirCostoEquipo(tx, movimiento.equipoId, anterior.monto);
      if (datos.equipoId && datos.equipoId !== movimiento.equipoId) await tx.equipoInstrumento.update({ where: { id: datos.equipoId }, data: { costoTotal: datos.monto } });
      for (const consultaId of new Set([anterior.consultaId, datos.consultaId])) if (consultaId) await regenerateHonorariosForConsulta(consultaId, tx);
    });
  } catch (error) {
    console.error(`Error al actualizar egreso ${id}:`, error);
    return { ok: false, message: mensajeDeError(error, "No se pudo guardar el egreso. Intenta de nuevo.") };
  }
  actualizarPantallasEgreso();
  return { ok: true };
}

export async function deleteEgreso(id: string): Promise<{ ok: boolean; message?: string }> {
  await requirePermission("editar_egresos");
  try {
    await prisma.$transaction(async (tx) => {
      const { egreso, movimiento } = await bloquearEgreso(tx, id);
      if (egreso.esAutomatico) throw new Error("Los egresos automáticos se quitan desde su origen.");
      await moverInventario(tx, movimiento, null);
      await tx.egreso.delete({ where: { id } });
      if (movimiento.equipoId) await corregirCostoEquipo(tx, movimiento.equipoId, egreso.monto);
      if (egreso.consultaId) await regenerateHonorariosForConsulta(egreso.consultaId, tx);
    });
  } catch (error) {
    console.error(`Error al eliminar egreso ${id}:`, error);
    return { ok: false, message: mensajeDeError(error, "No se pudo eliminar el egreso. Intenta de nuevo.") };
  }
  actualizarPantallasEgreso();
  return { ok: true };
}

export async function createTipoEgreso(input: unknown) {
  await requirePermission("editar_catalogos_contables");
  const parsed = TipoEgresoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  const data = parsed.data;
  const { tenantId } = await getTenantContext();
  const tipo = await prisma.tipoEgreso.upsert({ where: { tenantId_nombre: { tenantId, nombre: data.nombre } }, update: { categoriaEstadoResultados: data.categoriaEstadoResultados, activo: true }, create: { id: randomUUID(), tenantId, ...data, activo: true } });
  revalidatePath("/contabilidad/catalogos");
  return { ok: true, tipo };
}

export async function createDescripcionEgreso(input: unknown) {
  await requirePermission("editar_catalogos_contables", "crear_egresos");
  const parsed = DescripcionEgresoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  const data = parsed.data;
  const { tenantId } = await getTenantContext();
  const desc = await prisma.descripcionEgreso.upsert({ where: { tenantId_tipoEgresoId_nombre: { tenantId, tipoEgresoId: data.tipoEgresoId, nombre: data.nombre } }, update: { activo: true }, create: { id: randomUUID(), tenantId, ...data, activo: true } });
  revalidatePath("/contabilidad/catalogos");
  return { ok: true, desc };
}

export async function getEquiposInstrumentos() {
  await requirePermission("ver_contabilidad", "ver_equipos_instrumentos");
  return prisma.equipoInstrumento.findMany({ where: await tenantWhere<Prisma.EquipoInstrumentoWhereInput>(), orderBy: { createAt: "desc" } });
}

export async function upsertEquipoInstrumento(input: unknown) {
  await requirePermission("editar_equipos_instrumentos");
  const data = EquipoInstrumentoSchema.parse(input);
  if (data.id) {
    const existing = await prisma.equipoInstrumento.findFirst({
      where: await tenantWhere<Prisma.EquipoInstrumentoWhereInput>({ id: data.id }),
      select: { id: true },
    });
    if (!existing) throw new Error("Equipo o instrumento no encontrado");
    const { id: _id, ...changes } = data;
    void _id;
    await prisma.equipoInstrumento.update({ where: { id: existing.id }, data: changes });
  } else {
    await prisma.equipoInstrumento.create({ data: await withTenantData({ id: randomUUID(), ...data, activo: data.activo ?? true }) });
  }
  revalidatePath("/contabilidad/equipos-instrumentos");
}

export async function updateEstadoResultadosImpuesto(input: unknown) {
  await requirePermission("editar_catalogos_contables", "editar_tenant");
  const parsed = EstadoResultadosImpuestoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  const { tenantId } = await getTenantContext();
  const data = parsed.data;
  await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      estadoResultadosImpuestoActivo: data.activo,
      estadoResultadosImpuestoNombre: data.nombre,
      estadoResultadosImpuestoTasa: data.tasa,
    },
  });
  revalidatePath("/contabilidad/catalogos");
  revalidatePath("/contabilidad/estado-resultados");
  revalidatePath("/contabilidad/dashboard-financiero");
  return { ok: true };
}

export async function getEstadoResultados(year: number, month: number) {
  await requirePermission("ver_contabilidad", "ver_estado_resultados", "ver_dashboard_financiero");
  const from = startOfMonth(year, month);
  const to = endOfMonth(year, month);
  const { tenantId } = await getTenantContext();
  const [tenant, ingresos, egresos, honorarios, pacientesAtendidos] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        estadoResultadosImpuestoActivo: true,
        estadoResultadosImpuestoNombre: true,
        estadoResultadosImpuestoTasa: true,
      },
    }),
    prisma.ingreso.findMany({ where: await tenantWhere<Prisma.IngresoWhereInput>({ fecha: { gte: from, lte: to } }), include: { tipoIngreso: true } }),
    prisma.egreso.findMany({
      where: await tenantWhere<Prisma.EgresoWhereInput>({
        fecha: { gte: from, lte: to },
        OR: [{ referenciaTipo: null }, { referenciaTipo: { not: "HONORARIO" } }],
      }),
      include: { tipoEgreso: true },
    }),
    prisma.honorarioMedico.findMany({
      where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>({ estado: "LIQUIDADO", ingreso: { pago: { fechaPago: { gte: from, lte: to } } } }),
      select: { comision: true },
    }),
    prisma.consulta.count({ where: await tenantWhere<Prisma.ConsultaWhereInput>({ fechaConsulta: { gte: from, lte: to } }) }),
  ]);
  const impuestoConfiguracion = {
    activo: tenant?.estadoResultadosImpuestoActivo ?? false,
    nombre: tenant?.estadoResultadosImpuestoNombre ?? "Impuesto ISV",
    tasa: n(tenant?.estadoResultadosImpuestoTasa ?? 15),
  };
  return { month, year, ...calcularEstadoResultados({ ingresos, egresos, honorarios, pacientesAtendidos, impuestoConfiguracion }) };
}
