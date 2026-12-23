import "server-only";

import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { TENANT_PERMISSIONS } from "@/lib/permission-catalog";
import { calculateExpirationDateByPlan, resolveSubscriptionStatus } from "@/lib/subscription-status";
import { capturePaypalOrder, getPaypalOrder } from "@/lib/paypal";
import type { Prisma } from "@/lib/generated/prisma";

type PeriodoPlan = "mensual" | "trimestral" | "semestral" | "anual";

type FinalizeResult = {
  success: boolean;
  error?: string;
  tenantId?: string;
  tenantSlug?: string;
  userId?: string;
};

type PaypalOrderDetails = {
  status?: string;
  purchase_units?: Array<{
    payments?: {
      captures?: Array<{ id?: string; status?: string; amount?: { currency_code?: string; value?: string } }>;
    };
  }>;
};

function usernameFromEmail(email: string) {
  return email.split("@")[0].slice(0, 50);
}

function toCents(value: unknown) {
  return Math.round(Number(value) * 100);
}

/** Cobra la orden (si aún no se cobró) y devuelve la captura tal como la reporta PayPal. */
async function captureAndReadOrder(orderId: string) {
  try {
    await capturePaypalOrder(orderId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const mayBeCaptured = ["ORDER_ALREADY_CAPTURED", "UNPROCESSABLE_ENTITY", "RESOURCE_CONFLICT"]
      .some((code) => message.includes(code));
    if (!mayBeCaptured) throw error;
  }

  // Se consulta siempre la orden: es la fuente confiable del estado y del monto cobrado.
  const order = await getPaypalOrder(orderId) as PaypalOrderDetails;
  return order.purchase_units?.[0]?.payments?.captures?.[0];
}

async function ensureTenantAdmin(tx: Prisma.TransactionClient, tenant: { id: string; contactoCorreo: string | null }) {
  let adminRole = await tx.rol.findFirst({
    where: { tenantId: tenant.id, nombre: "AdministradorTenant" },
  });

  if (!adminRole) {
    adminRole = await tx.rol.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        nombre: "AdministradorTenant",
        descripcion: "Administrador principal del tenant",
        activo: true,
      },
    });
  }

  // Solo permisos de clínica: la tabla también contiene los de plataforma (gestionar_tenants, etc.).
  for (const permission of TENANT_PERMISSIONS) {
    const permiso = await tx.permiso.upsert({
      where: { nombre: permission.nombre },
      update: { descripcion: permission.descripcion, activo: true },
      create: { id: randomUUID(), nombre: permission.nombre, descripcion: permission.descripcion, activo: true },
    });
    await tx.rolPermiso.upsert({
      where: { rolId_permisoId: { rolId: adminRole.id, permisoId: permiso.id } },
      update: {},
      create: { id: randomUUID(), rolId: adminRole.id, permisoId: permiso.id },
    });
  }

  const correo = tenant.contactoCorreo?.toLowerCase();
  if (!correo) throw new Error("La pre-suscripción no tiene correo de contacto");

  return tx.usuarios.create({
    data: {
      id: randomUUID(),
      tenantId: tenant.id,
      usuario: usernameFromEmail(correo),
      correo,
      contrasena: await bcrypt.hash(randomUUID(), 10),
      empleado_id: null,
      rol_id: adminRole.id,
      activo: true,
      DebeCambiarPassword: false,
    },
  });
}

/**
 * Confirma con PayPal el pago de una orden y aplica el plan de su factura.
 * Lo usan el alta de clínicas, la renovación y el webhook. Es idempotente: una orden extiende
 * la suscripción una sola vez, y el plan y el monto salen de la factura guardada al crear la orden.
 */
export async function finalizeSubscriptionPayment(orderId: string, tenantId?: string): Promise<FinalizeResult> {
  if (!orderId) return { success: false, error: "Orden de PayPal inválida" };

  const invoice = await prisma.tenantInvoice.findFirst({
    where: { paypalOrderId: orderId, ...(tenantId ? { tenantId } : {}) },
  });
  if (!invoice) return { success: false, error: "No existe una factura para esta orden" };

  let captureId: string | null = null;
  if (invoice.estado !== "pagada") {
    const capture = await captureAndReadOrder(orderId);

    if (capture?.status === "PENDING") {
      return { success: false, error: "PayPal está revisando el pago. El plan se activará cuando lo confirme." };
    }
    if (!capture?.id || capture.status !== "COMPLETED") {
      return { success: false, error: "PayPal no confirmó el pago de la orden" };
    }
    if (
      capture.amount?.currency_code !== invoice.moneda
      || toCents(capture.amount?.value) !== toCents(invoice.total ?? invoice.monto)
    ) {
      console.error("PayPal: el monto cobrado no coincide con la factura", { orderId, invoiceId: invoice.id });
      return { success: false, error: "El monto pagado no coincide con el del plan. Contacta a soporte." };
    }
    captureId = capture.id;
  }

  const result = await prisma.$transaction(async (tx) => {
    // Marca la factura y comprueba a la vez que nadie la haya aplicado antes (webhook y navegador compiten).
    const claimed = captureId
      ? await tx.tenantInvoice.updateMany({
        where: { id: invoice.id, estado: { not: "pagada" } },
        data: { estado: "pagada", fechaPago: new Date(), paypalCaptureId: captureId },
      })
      : { count: 0 };

    const tenant = await tx.tenant.findUniqueOrThrow({
      where: { id: invoice.tenantId },
      include: { usuarios: { orderBy: { createAt: "asc" } } },
    });
    const correoContacto = tenant.contactoCorreo?.toLowerCase();
    let admin = tenant.usuarios.find((user) => user.correo?.toLowerCase() === correoContacto) ?? tenant.usuarios[0];

    if (claimed.count > 0) {
      const isNewTenant = tenant.estado === "pendiente_pago" || tenant.usuarios.length === 0;
      if (!admin) admin = await ensureTenantAdmin(tx, tenant);

      const paquete = await tx.paquete.findUniqueOrThrow({ where: { id: invoice.paqueteId } });
      const periodoPlan = invoice.periodoPlan as PeriodoPlan;
      const nextBillingDate = calculateExpirationDateByPlan(periodoPlan);
      // Una clínica desactivada por el administrador de la plataforma no se reactiva sola al pagar.
      const activo = isNewTenant ? true : tenant.activo;

      await tx.tenant.update({
        where: { id: tenant.id },
        data: {
          activo,
          paqueteId: paquete.id,
          plan: paquete.nombre,
          maxUsuarios: paquete.maxUsuarios,
          periodoPlan,
          trialEndsAt: null,
          proximoPago: nextBillingDate,
          fechaExpiracion: nextBillingDate,
          estado: resolveSubscriptionStatus({ tenantActivo: activo, fechaExpiracion: nextBillingDate }),
          paypalCustomerId: null,
        },
      });
    }

    return { tenantId: tenant.id, tenantSlug: tenant.slug, userId: admin?.id };
  }, { timeout: 30_000 });

  return { success: true, ...result };
}
