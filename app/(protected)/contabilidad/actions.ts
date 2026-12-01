"use server";

import { requirePermission } from "@/lib/authz";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { MetodoPago, Prisma } from "@/lib/generated/prisma";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { getTenantContext } from "@/lib/tenant";
import { ensureAccountingCatalogs } from "@/lib/accounting/catalogs";
import { regenerateHonorariosForConsulta, regenerateHonorariosForIngreso, syncIngresoFromPago } from "@/lib/accounting/sync";
import { DescripcionEgresoSchema, EgresoSchema, EquipoInstrumentoSchema, EstadoResultadosImpuestoSchema, HonorarioEstadoSchema, HonorarioUpdateSchema, IngresoSchema, TipoEgresoSchema, TipoIngresoSchema } from "./schema";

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
  return prisma.ingreso.findMany({
    where: await tenantWhere<Prisma.IngresoWhereInput>(),
    include: { tipoIngreso: true, paciente: true, medico: { include: { empleado: true } }, consulta: true, pago: true, honorarios: true },
    orderBy: { fecha: "desc" },
  });
}

export async function syncIngresosFromPagos() {
  await requirePermission("ver_ingresos", "crear_ingresos");
  await prisma.$transaction(async (tx) => {
    const ingresosRevertidos = await tx.ingreso.findMany({
      where: await tenantWhere<Prisma.IngresoWhereInput>({ pago: { estado: "REVERTIDO" } }),
      select: { id: true },
    });
    const ingresoIds = ingresosRevertidos.map((ingreso) => ingreso.id);

    if (ingresoIds.length > 0) {
      const honorarios = await tx.honorarioMedico.findMany({
        where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>({ ingresoId: { in: ingresoIds } }),
        select: { id: true },
      });
      const honorarioIds = honorarios.map((honorario) => honorario.id);

      if (honorarioIds.length > 0) {
        await tx.egreso.deleteMany({
          where: await tenantWhere<Prisma.EgresoWhereInput>({ referenciaTipo: "HONORARIO", referenciaId: { in: honorarioIds } }),
        });
        await tx.honorarioMedico.deleteMany({
          where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>({ id: { in: honorarioIds } }),
        });
      }
      await tx.ingreso.deleteMany({ where: await tenantWhere<Prisma.IngresoWhereInput>({ id: { in: ingresoIds } }) });
    }

    const pagos = await tx.pago.findMany({ where: await tenantWhere<Prisma.PagoWhereInput>({ estado: { not: "REVERTIDO" } }), select: { id: true } });
    for (const pago of pagos) await syncIngresoFromPago(pago.id, tx);
  });
  revalidatePath("/contabilidad/ingresos");
  revalidatePath("/contabilidad/honorarios");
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
  await prisma.$transaction(async (tx) => {
    const honorarios = await tx.honorarioMedico.findMany({ where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>({ ingresoId: id }), select: { id: true } });
    const honorarioIds = honorarios.map((honorario) => honorario.id);
    if (honorarioIds.length > 0) {
      await tx.egreso.deleteMany({ where: await tenantWhere<Prisma.EgresoWhereInput>({ referenciaTipo: "HONORARIO", referenciaId: { in: honorarioIds } }) });
      await tx.honorarioMedico.deleteMany({ where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>({ id: { in: honorarioIds } }) });
    }
    await tx.ingreso.delete({ where: { id } });
  });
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
  // Actualiza registros creados antes de que el total se obtuviera desde los
  // detalles de la consulta, sin reemplazar el porcentaje que el usuario haya
  // ajustado manualmente para un honorario.
  const honorarios = await prisma.honorarioMedico.findMany({
    where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>(),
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
    const totalBruto = honorario.consulta.detalles
      .filter((detalle) => detalle.servicioId === honorario.servicioId)
      .reduce((total, detalle) => total + n(detalle.precioAplicado) * detalle.cantidad, 0);
    const costoLaboratorio = honorario.consulta.egresos
      .filter((egreso) => egreso.servicioId === honorario.servicioId)
      .reduce((total, egreso) => total + n(egreso.monto), 0);
    const totalServicio = Math.max(totalBruto - costoLaboratorio, 0);
    const comision = totalServicio * (n(honorario.porcentaje) / 100);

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

export async function updateHonorario(id: string, input: unknown) {
  await requirePermission("editar_honorarios");
  const data = HonorarioUpdateSchema.parse(input);
  const h = await prisma.honorarioMedico.findFirst({ where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>({ id }) });
  if (!h) throw new Error("Honorario no encontrado");
  const comision = n(h.totalServicio) * (data.porcentaje / 100);
  await prisma.honorarioMedico.update({ where: { id }, data: { porcentaje: data.porcentaje, comision, comentario: data.comentario } });
  revalidatePath("/contabilidad/honorarios");
  revalidatePath("/contabilidad/estado-resultados");
}

export async function updateHonorarioEstado(input: unknown) {
  await requirePermission("liquidar_honorarios");
  const parsed = HonorarioEstadoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  const data = parsed.data;
  const h = await prisma.honorarioMedico.findFirst({ where: await tenantWhere<Prisma.HonorarioMedicoWhereInput>({ id: data.id }) });
  if (!h) return { ok: false, message: "Honorario no encontrado" };
  await prisma.honorarioMedico.update({ where: { id: data.id }, data: { estado: data.estado, comentario: data.comentario, fechaLiquidado: data.estado === "LIQUIDADO" ? new Date() : null } });
  if (data.estado === "LIQUIDADO") {
    const { tenantId } = await getTenantContext();
    const { tiposEgreso } = await ensureAccountingCatalogs(tenantId);
    const tipo = tiposEgreso.find((t) => t.nombre === "Nómina") ?? tiposEgreso[0];
    if (tipo) {
      const egresoExistente = await prisma.egreso.findFirst({ where: await tenantWhere<Prisma.EgresoWhereInput>({ referenciaTipo: "HONORARIO", referenciaId: data.id }) });
      if (egresoExistente) {
        await prisma.egreso.update({ where: { id: egresoExistente.id }, data: { monto: h.comision, comentario: data.comentario, fecha: new Date() } });
      } else {
        await prisma.egreso.create({ data: await withTenantData({ id: randomUUID(), tipoEgresoId: tipo.id, cantidad: 1, metodoPago: "TRANSFERENCIA" as MetodoPago, monto: h.comision, comentario: data.comentario ?? "Liquidación automática de honorario médico", fecha: new Date(), esAutomatico: true, referenciaTipo: "HONORARIO", referenciaId: data.id }) });
      }
    }
  } else {
    await prisma.egreso.deleteMany({ where: await tenantWhere<Prisma.EgresoWhereInput>({ referenciaTipo: "HONORARIO", referenciaId: data.id }) });
  }
  revalidatePath("/contabilidad/honorarios");
  revalidatePath("/contabilidad/egresos");
  revalidatePath("/contabilidad/estado-resultados");
  return { ok: true };
}

export async function getEgresos() {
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

export async function createEgreso(input: unknown) {
  await requirePermission("crear_egresos");
  const parsed = EgresoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  const data = parsed.data;
  const egreso = await prisma.$transaction(async (tx) => {
    let descripcionEgresoId = data.descripcionEgresoId ?? null;
    const productoId = data.productoId ?? null;
    const servicioId = data.servicioId ?? null;
    const equipoId = data.equipoId ?? null;
    const tipo = await validateLaboratorioConsulta(tx, data);
    let productoInventarioId = productoId;
    let equipoInstrumentoId = equipoId;
    if (!descripcionEgresoId && data.descripcionManual) {
      if (tipo.nombre === "Materiales Odontológicos") {
        const producto = await tx.producto.upsert({
          where: { tenantId_nombre: { tenantId: tipo.tenantId!, nombre: data.descripcionManual } },
          update: { stock: { increment: Math.trunc(data.cantidad) }, activo: true },
          create: { id: randomUUID(), tenantId: tipo.tenantId, nombre: data.descripcionManual, descripcion: data.comentario, tipo: "CONSUMIBLE", unidad: "unidad", stock: Math.trunc(data.cantidad), stockMinimo: 0, activo: true },
        });
        productoInventarioId = producto.id;
      }
      if (tipo.nombre === "Equipos e Instrumentos") {
        const equipo = await tx.equipoInstrumento.upsert({
          where: { tenantId_nombre: { tenantId: tipo.tenantId!, nombre: data.descripcionManual } },
          update: { cantidad: { increment: data.cantidad }, costoTotal: data.monto, activo: true },
          create: { id: randomUUID(), tenantId: tipo.tenantId, nombre: data.descripcionManual, descripcion: data.comentario, cantidad: data.cantidad, costoTotal: data.monto, activo: true },
        });
        equipoInstrumentoId = equipo.id;
      }
      const desc = await tx.descripcionEgreso.upsert({ where: { tenantId_tipoEgresoId_nombre: { tenantId: tipo.tenantId!, tipoEgresoId: tipo.id, nombre: data.descripcionManual } }, update: { productoId: productoInventarioId, servicioId, equipoId: equipoInstrumentoId, activo: true }, create: { id: randomUUID(), tenantId: tipo.tenantId, tipoEgresoId: tipo.id, nombre: data.descripcionManual, productoId: productoInventarioId, servicioId, equipoId: equipoInstrumentoId, activo: true } });
      descripcionEgresoId = desc.id;
    }
    if (tipo.nombre === "Materiales Odontológicos" && productoInventarioId && !data.descripcionManual) await tx.producto.update({ where: { id: productoInventarioId }, data: { stock: { increment: Math.trunc(data.cantidad) } } });
    if (tipo.nombre === "Equipos e Instrumentos" && equipoInstrumentoId && !data.descripcionManual) await tx.equipoInstrumento.update({ where: { id: equipoInstrumentoId }, data: { cantidad: { increment: data.cantidad }, costoTotal: data.monto } });
    const egreso = await tx.egreso.create({ data: await withTenantData({ id: randomUUID(), ...data, metodoPago: data.metodoPago as MetodoPago, descripcionEgresoId, productoId: productoInventarioId, servicioId, equipoId: equipoInstrumentoId, consultaId: data.consultaId ?? null }) });
    if (egreso.consultaId) await regenerateHonorariosForConsulta(egreso.consultaId, tx);
    return egreso;
  });
  revalidatePath("/contabilidad/egresos");
  revalidatePath("/contabilidad/estado-resultados");
  revalidatePath("/contabilidad/honorarios");
  return { ok: true, egreso };
}

export async function updateEgreso(id: string, input: unknown) {
  await requirePermission("editar_egresos");
  const parsed = EgresoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.errors[0]?.message ?? "Datos inválidos" };
  const existing = await prisma.egreso.findFirst({ where: await tenantWhere<Prisma.EgresoWhereInput>({ id }) });
  if (!existing) return { ok: false, message: "Egreso no encontrado" };
  if (existing.esAutomatico) return { ok: false, message: "Los egresos automáticos se modifican desde su origen." };
  const data = parsed.data;
  await prisma.$transaction(async (tx) => {
    await validateLaboratorioConsulta(tx, data);
    await tx.egreso.update({ where: { id }, data: { ...data, metodoPago: data.metodoPago as MetodoPago, descripcionEgresoId: data.descripcionEgresoId ?? null, productoId: data.productoId ?? null, servicioId: data.servicioId ?? null, equipoId: data.equipoId ?? null, consultaId: data.consultaId ?? null } });
    const consultaIds = [...new Set([existing.consultaId, data.consultaId].filter(Boolean) as string[])];
    for (const consultaId of consultaIds) await regenerateHonorariosForConsulta(consultaId, tx);
  });
  revalidatePath("/contabilidad/egresos");
  revalidatePath("/contabilidad/estado-resultados");
  revalidatePath("/contabilidad/honorarios");
  return { ok: true };
}

export async function deleteEgreso(id: string) {
  await requirePermission("editar_egresos");
  const existing = await prisma.egreso.findFirst({ where: await tenantWhere<Prisma.EgresoWhereInput>({ id }) });
  if (!existing) return { ok: false, message: "Egreso no encontrado" };
  if (existing.esAutomatico) return { ok: false, message: "Los egresos automáticos se quitan desde su origen." };
  await prisma.$transaction(async (tx) => {
    await tx.egreso.delete({ where: { id } });
    if (existing.consultaId) await regenerateHonorariosForConsulta(existing.consultaId, tx);
  });
  revalidatePath("/contabilidad/egresos");
  revalidatePath("/contabilidad/estado-resultados");
  revalidatePath("/contabilidad/honorarios");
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
  const ingresosServicios = ingresos.filter(i => i.tipoIngreso.nombre === "Servicio").reduce((a, i) => a + n(i.monto), 0);
  const otrosIngresos = ingresos.filter(i => i.tipoIngreso.nombre !== "Servicio").reduce((a, i) => a + n(i.monto), 0);
  const totalIngresos = ingresosServicios + otrosIngresos;
  const agruparEgresosPorCategoria = (categoria: string) => egresos.filter(e => e.tipoEgreso.categoriaEstadoResultados === categoria).reduce<Record<string, number>>((acc, e) => { acc[e.tipoEgreso.nombre] = (acc[e.tipoEgreso.nombre] ?? 0) + n(e.monto); return acc; }, {});
  const totalPorTipo = (items: Record<string, number>) => Object.values(items).reduce((total, monto) => total + monto, 0);
  const honorariosMedicos = honorarios.reduce((a, h) => a + n(h.comision), 0);
  const costosPorTipo = agruparEgresosPorCategoria("COSTOS");
  const gastosOperacionPorTipo = agruparEgresosPorCategoria("GASTOS_OPERACION");
  const gastosFinancierosPorTipo = agruparEgresosPorCategoria("GASTOS_FINANCIEROS");
  const impuestosPorTipo = agruparEgresosPorCategoria("IMPUESTOS");
  const materiales = costosPorTipo["Materiales Odontológicos"] ?? 0;
  const laboratorio = costosPorTipo["Laboratorio"] ?? 0;
  const costos = honorariosMedicos + totalPorTipo(costosPorTipo);
  const gastosOperacion = totalPorTipo(gastosOperacionPorTipo);
  const gastosFinancieros = totalPorTipo(gastosFinancierosPorTipo);
  const impuestosRegistrados = totalPorTipo(impuestosPorTipo);
  const utilidadBruta = totalIngresos - costos;
  const utilidadOperativa = utilidadBruta - gastosOperacion;
  const utilidadAntesImpuestos = utilidadOperativa - gastosFinancieros;
  const impuestoConfiguracion = {
    activo: tenant?.estadoResultadosImpuestoActivo ?? false,
    nombre: tenant?.estadoResultadosImpuestoNombre ?? "Impuesto ISV",
    tasa: n(tenant?.estadoResultadosImpuestoTasa ?? 15),
  };
  const impuestoCalculado = impuestoConfiguracion.activo ? Math.max(utilidadAntesImpuestos, 0) * (impuestoConfiguracion.tasa / 100) : 0;
  const impuestos = impuestosRegistrados + impuestoCalculado;
  const utilidadNeta = utilidadAntesImpuestos - impuestos;
  const pct = (v: number) => totalIngresos ? (v / totalIngresos) * 100 : 0;
  return { month, year, ingresosServicios, otrosIngresos, totalIngresos, honorariosMedicos, materiales, laboratorio, costos, utilidadBruta, gastosOperacion, utilidadOperativa, gastosFinancieros, utilidadAntesImpuestos, impuestosRegistrados, impuestoConfiguracion, impuestoCalculado, impuestos, utilidadNeta, pacientesAtendidos, ticketPromedio: pacientesAtendidos ? totalIngresos / pacientesAtendidos : 0, indicadores: { margenBruto: pct(utilidadBruta), margenOperativo: pct(utilidadOperativa), margenNeto: pct(utilidadNeta), costoVentas: pct(costos), indiceHonorarios: pct(honorariosMedicos), costoMateriales: pct(materiales), costoLaboratorio: pct(laboratorio), gastosOperativos: pct(gastosOperacion) }, costosPorTipo, gastosOperacionPorTipo, gastosFinancierosPorTipo, impuestosPorTipo };
}
