"use server";

import { requirePermission } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import {
  CreateOrdenCobroSchema,
  type CreateOrdenCobroInput,
  type OrdenCobroWithRelations,
} from "./schema";
import { aCentavos, bloquearFinanciamiento, cuotasSinOrden } from "@/lib/cobros";
import { getTenantContext } from "@/lib/tenant";
import { tenantWhere } from "@/lib/tenant-query";
import { Prisma } from "@/lib/generated/prisma";

export async function createOrdenCobro(
  data: CreateOrdenCobroInput
): Promise<{ success: true; data: OrdenCobroWithRelations } | { success: false; error: string }> {
  try {
  await requirePermission("crear_pagos");
    const validated = CreateOrdenCobroSchema.parse(data);

    const orden = await prisma.$transaction(async (tx) => {
      if (validated.financiamientoId) await bloquearFinanciamiento(tx, validated.financiamientoId);
      const { tenantId } = await getTenantContext();
      const { pacienteId, monto, concepto } = validated;
      const planTratamientoId = validated.planTratamientoId || null;
      const financiamientoId = validated.financiamientoId || null;
      const consultaId = validated.consultaId || null;
      const seguimientoId = validated.seguimientoId || null;

      // Todo lo que se relaciona con la orden debe ser de la clínica y del mismo paciente.
      const [paciente, plan, financiamiento, consulta, seguimiento] = await Promise.all([
        tx.paciente.findFirst({ where: { id: pacienteId, tenantId }, select: { id: true } }),
        planTratamientoId ? tx.planTratamiento.findFirst({ where: { id: planTratamientoId, tenantId, pacienteId }, select: { id: true } }) : true,
        financiamientoId
          ? tx.financiamiento.findFirst({
              where: { id: financiamientoId, tenantId, pacienteId, estado: { not: "CANCELADO" } },
              select: {
                cuotasFinanciamiento: { where: { pagada: false }, select: { numero: true, monto: true } },
                ordenesCobro: { where: { estado: "PENDIENTE", esAnticipo: false }, select: { monto: true } },
              },
            })
          : null,
        consultaId ? tx.consulta.findFirst({ where: { id: consultaId, tenantId, cita: { pacienteId } }, select: { id: true } }) : true,
        seguimientoId ? tx.seguimiento.findFirst({ where: { id: seguimientoId, tenantId, pacienteId }, select: { id: true } }) : true,
      ]);
      if (!paciente) throw new Error("No se encontró al paciente.");
      if (!plan) throw new Error("El plan de tratamiento no es de este paciente.");
      if (financiamientoId && !financiamiento) throw new Error("El financiamiento no es de este paciente o está cancelado.");
      if (!consulta) throw new Error("La consulta no es de este paciente.");
      if (!seguimiento) throw new Error("El seguimiento no es de este paciente.");
      if (financiamiento) {
        const porCobrar = cuotasSinOrden(financiamiento.cuotasFinanciamiento, financiamiento.ordenesCobro).reduce((total, cuota) => total + aCentavos(cuota.monto), 0);
        if (aCentavos(monto) > porCobrar) throw new Error("Esas cuotas ya están pagadas o ya tienen una orden de cobro. Actualiza la página y revisa el monto.");
      }

      return tx.ordenDeCobro.create({
        data: { id: randomUUID(), tenantId, pacienteId, planTratamientoId, financiamientoId, consultaId, seguimientoId, monto, concepto, estado: "PENDIENTE" },
        include: { paciente: true, planTratamiento: true, financiamiento: true, consulta: true, seguimiento: true, pagos: true },
      });
    });

    revalidatePath("/pagos");
    revalidatePath(`/pacientes/${validated.pacienteId}/perfil`);

    return { success: true, data: mapOrdenToWithRelations(orden) };
  } catch (error) {
    console.error("Error al crear orden de cobro:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error al crear orden de cobro",
    };
  }
}

export async function anularOrdenCobro(
  ordenId: string
): Promise<{ success: true } | { success: false; error: string }> {
  try {
  await requirePermission("editar_pago");
    const { count } = await prisma.ordenDeCobro.updateMany({
      where: await tenantWhere<Prisma.OrdenDeCobroWhereInput>({ id: ordenId, estado: "PENDIENTE" }),
      data: { estado: "ANULADA" },
    });
    // Una orden pagada ya está en contabilidad: primero se revierte su pago, que también quita el ingreso.
    if (count === 0) return { success: false, error: "Solo se puede anular una orden pendiente. Si ya se pagó, primero revierte el pago." };
    const orden = await prisma.ordenDeCobro.findFirst({ where: await tenantWhere<Prisma.OrdenDeCobroWhereInput>({ id: ordenId }), select: { pacienteId: true } });
    revalidatePath("/pagos");
    if (orden) revalidatePath(`/pacientes/${orden.pacienteId}/perfil`);
    return { success: true };
  } catch (error) {
    console.error("Error al anular orden:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error al anular orden",
    };
  }
}

function mapOrdenToWithRelations(r: {
  id: string;
  pacienteId: string;
  planTratamientoId: string | null;
  financiamientoId: string | null;
  consultaId: string | null;
  seguimientoId: string | null;
  monto: unknown;
  concepto: string;
  estado: string;
  fechaEmision: Date;
  fechaPago: Date | null;
  paciente?: { nombre: string; apellido: string } | null;
  planTratamiento?: { nombre: string } | null;
  financiamiento?: { id: string } | null;
  consulta?: { id: string } | null;
  seguimiento?: { id: string } | null;
  pagos?: { monto: unknown; estado: string }[] | null;
}): OrdenCobroWithRelations {
  const monto = Number(r.monto);
  const pagosActivos = r.pagos?.filter((pago) => pago.estado !== "REVERTIDO") ?? [];
  const montoAbonado = pagosActivos.reduce((total, pago) => total + aCentavos(pago.monto), 0) / 100;
  // Una orden pagada o anulada no debe nada.
  const saldoPendiente = r.estado === "PENDIENTE" ? Math.max(aCentavos(monto) - aCentavos(montoAbonado), 0) / 100 : 0;
  return {
    id: r.id,
    pacienteId: r.pacienteId,
    planTratamientoId: r.planTratamientoId,
    financiamientoId: r.financiamientoId,
    consultaId: r.consultaId,
    seguimientoId: r.seguimientoId,
    monto,
    montoAbonado,
    saldoPendiente,
    concepto: r.concepto,
    estado: r.estado,
    fechaEmision: r.fechaEmision,
    fechaPago: r.fechaPago,
    pacienteNombre: r.paciente
      ? `${r.paciente.nombre} ${r.paciente.apellido}`
      : undefined,
    planRef: r.planTratamiento?.nombre,
    financiamientoRef: r.financiamiento ? `Fin. #${r.financiamiento.id.slice(0, 8)}` : undefined,
    consultaRef: r.consulta ? `Consulta #${r.consulta.id.slice(0, 8)}` : undefined,
    seguimientoRef: r.seguimiento ? `Seguimiento #${r.seguimiento.id.slice(0, 8)}` : undefined,
  };
}
