"use server";

import { requirePermission } from "@/lib/authz";
import { getSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { createPaypalOrder } from "@/lib/paypal";
import { finalizeSubscriptionPayment } from "@/lib/onboarding-payment";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { resolveSubscriptionStatus } from "@/lib/subscription-status";

// Checkout abierto pero sin pagar: no es una cuenta por cobrar, así que no cuenta como "pendiente".
const CHECKOUT_STARTED = "iniciada";

export interface BillingProfileInput {
  facturarNombre: string;
  facturarCorreo: string;
  facturarTelefono?: string;
  facturarTaxId?: string;
  facturarDireccion?: string;
  facturarCiudad?: string;
  facturarPais?: string;
  facturarPostal?: string;
}

export async function getTenantBilling() {
  const session = await getSession();
  if (!session?.TenantId) return null;

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.TenantId },
    include: {
      paquete: true,
      tenantInvoices: { where: { estado: { not: CHECKOUT_STARTED } }, orderBy: { createAt: "desc" }, take: 10 },
    },
  });

  if (!tenant) return null;

  const paquetesDisponibles = await prisma.paquete.findMany({
    where: { activo: true },
    orderBy: [{ precio: "asc" }, { nombre: "asc" }],
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      precio: true,
      precioTrimestral: true,
      precioSemestral: true,
      precioAnual: true,
      maxUsuarios: true,
    },
  });

  const status = resolveSubscriptionStatus({
    tenantActivo: tenant.activo,
    trialEndsAt: tenant.trialEndsAt,
    fechaExpiracion: tenant.fechaExpiracion,
    proximoPago: tenant.proximoPago,
  });

  if (tenant.estado !== status) {
    await prisma.tenant.update({ where: { id: tenant.id }, data: { estado: status } });
    tenant.estado = status;
  }

  return {
    ...tenant,
    paquetesDisponibles,
  };
}

function calculateAmountByPeriod(paquete: {
  precio: unknown;
  precioTrimestral: unknown;
  precioSemestral: unknown;
  precioAnual: unknown;
}, periodoPlan: "mensual" | "trimestral" | "semestral" | "anual") {
  const mensual = Number(paquete.precio ?? 0);
  if (periodoPlan === "trimestral") return Number(paquete.precioTrimestral ?? mensual * 3);
  if (periodoPlan === "semestral") return Number(paquete.precioSemestral ?? mensual * 6);
  if (periodoPlan === "anual") return Number(paquete.precioAnual ?? mensual * 12);
  return mensual;
}

export async function createPaypalSdkOrderForPlan(
  periodoPlan: "mensual" | "trimestral" | "semestral" | "anual",
  selectedPaqueteId?: string,
  cardHolderName?: string,
) {
  await requirePermission("editar_tenant");
  const session = await getSession();
  if (!session?.TenantId) return { success: false as const, error: "Sesión inválida" };

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.TenantId },
    include: { paquete: true },
  });

  if (!tenant) return { success: false as const, error: "Tenant no encontrado" };

  const paqueteToCharge = selectedPaqueteId
    ? await prisma.paquete.findFirst({ where: { id: selectedPaqueteId, activo: true } })
    : tenant.paquete;

  if (!paqueteToCharge) return { success: false as const, error: "No hay paquete activo para cobrar" };

  try {
    const monto = calculateAmountByPeriod(paqueteToCharge, periodoPlan);
    const cardHolder = cardHolderName?.trim();
    const order = await createPaypalOrder(monto, `Plan ${paqueteToCharge.nombre} (${periodoPlan})`, tenant.slug, {
      customId: cardHolder ? `holder:${cardHolder.slice(0, 60)}` : undefined,
    });

    // El plan elegido queda en la factura y solo se aplica a la clínica cuando PayPal confirma el pago.
    await prisma.tenantInvoice.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        paqueteId: paqueteToCharge.id,
        periodoPlan,
        monto,
        subtotal: monto,
        impuesto: 0,
        total: monto,
        moneda: "USD",
        estado: CHECKOUT_STARTED,
        numeroFactura: `INV-${Date.now()}`,
        facturarNombre: tenant.contactoNombre,
        facturarCorreo: tenant.contactoCorreo,
        facturarTelefono: tenant.telefono,
        facturarPais: tenant.paisCodigo,
        descripcion: `Suscripción ${paqueteToCharge.nombre} (${periodoPlan})`,
        paypalOrderId: String(order.id),
      },
    });

    return { success: true as const, orderId: String(order.id) };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "No se pudo iniciar el pago con PayPal",
    };
  }
}

export async function capturePaypalAndCreateInvoice(orderId: string) {
  const session = await requirePermission("editar_tenant");

  try {
    const result = await finalizeSubscriptionPayment(orderId, session.TenantId);
    if (!result.success) {
      return { success: false as const, error: result.error ?? "No se pudo confirmar el pago con PayPal" };
    }

    revalidatePath("/billing");
    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Error al confirmar pago con PayPal",
    };
  }
}

export async function saveTenantBillingProfile(input: BillingProfileInput) {
  await requirePermission("editar_tenant");
  const session = await getSession();
  if (!session?.TenantId) return { success: false as const, error: "Sesión inválida" };

  if (!input.facturarNombre.trim() || !input.facturarCorreo.includes("@")) {
    return { success: false as const, error: "Nombre y correo de facturación son obligatorios" };
  }

  const tenant = await prisma.tenant.findUnique({ where: { id: session.TenantId } });
  if (!tenant) return { success: false as const, error: "Tenant no encontrado" };

  await prisma.tenant.update({
    where: { id: session.TenantId },
    data: {
      contactoNombre: input.facturarNombre.trim(),
      contactoCorreo: input.facturarCorreo.trim(),
      telefono: input.facturarTelefono?.trim() || tenant.telefono,
      paisCodigo: input.facturarPais?.trim() || tenant.paisCodigo,
    },
  });

  revalidatePath("/billing");
  return { success: true as const };
}
