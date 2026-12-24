import "server-only";

import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { prisma, prismaSinBitacora } from "@/lib/prisma";
import { asegurarPermisos } from "@/lib/rol-administrador";
import { fechaTrasPagar } from "@/lib/renovacion";
import { resolveSubscriptionStatus } from "@/lib/subscription-status";
import { capturePaypalOrder, getPaypalOrder } from "@/lib/paypal";
import type { Prisma, TenantInvoice } from "@/lib/generated/prisma";

type FinalizeResult = {
  success: boolean;
  /** Verdadero solo para la llamada que activó el plan. */
  aplicado?: boolean;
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

async function ensureTenantAdmin(tx: Prisma.TransactionClient, tenant: { id: string; contactoCorreo: string | null }, permisos: string[]) {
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
  await tx.rolPermiso.createMany({
    data: permisos.map((permisoId) => ({ id: randomUUID(), rolId: adminRole.id, permisoId })),
    skipDuplicates: true,
  });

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

  return aplicarPago(invoice, captureId ? { paypalCaptureId: captureId } : null);
}

/**
 * Aplica a la clínica el plan de una factura cuyo pago ya confirmó la pasarela. `comprobante` es la referencia del
 * cobro, o null si la factura ya estaba pagada. Una factura extiende la suscripción una sola vez aunque el aviso de la
 * pasarela, el navegador y la revisión automática lleguen juntos.
 */
export async function aplicarPago(invoice: TenantInvoice, comprobante: Pick<Prisma.TenantInvoiceUpdateManyMutationInput, "paypalCaptureId" | "pagaditoReferencia" | "motivoRechazo"> | null): Promise<FinalizeResult> {
  const permisos = await asegurarPermisos();

  // Sin la bitácora automática: escribe por otra conexión y esperaría a la clínica que aquí queda apartada.
  const result = await prismaSinBitacora.$transaction(async (tx) => {
    // Aparta la clínica primero: dos pagos distintos a la vez deben sumar sus períodos, no pisarse.
    await tx.$queryRaw`SELECT id FROM Tenant WHERE id = ${invoice.tenantId} FOR UPDATE`;

    const claimed = comprobante
      ? await tx.tenantInvoice.updateMany({
        where: { id: invoice.id, estado: { not: "pagada" } },
        data: { ...comprobante, estado: "pagada", fechaPago: new Date() },
      })
      : { count: 0 };

    const tenant = await tx.tenant.findUniqueOrThrow({
      where: { id: invoice.tenantId },
      include: { paquete: true, usuarios: { orderBy: { createAt: "asc" } } },
    });
    const correoContacto = tenant.contactoCorreo?.toLowerCase();
    let admin = tenant.usuarios.find((user) => user.correo?.toLowerCase() === correoContacto) ?? tenant.usuarios[0];

    if (claimed.count > 0) {
      const isNewTenant = tenant.estado === "pendiente_pago" || tenant.usuarios.length === 0;
      if (!admin) admin = await ensureTenantAdmin(tx, tenant, permisos);

      const paquete = await tx.paquete.findUniqueOrThrow({ where: { id: invoice.paqueteId } });
      const pagadoHasta = fechaTrasPagar({
        suscripcion: tenant,
        periodo: invoice.periodoPlan,
        mismoPlan: tenant.paqueteId === paquete.id,
        mensualActual: Number((tenant.paquete ?? paquete).precio ?? 0),
        mensualNuevo: Number(paquete.precio ?? 0),
      });
      // Una clínica desactivada por el administrador de la plataforma no se reactiva sola al pagar.
      const activo = isNewTenant ? true : tenant.activo;

      await tx.tenant.update({
        where: { id: tenant.id },
        data: {
          activo,
          paqueteId: paquete.id,
          plan: paquete.nombre,
          maxUsuarios: paquete.maxUsuarios,
          periodoPlan: invoice.periodoPlan,
          trialEndsAt: null,
          proximoPago: pagadoHasta,
          fechaExpiracion: pagadoHasta,
          estado: resolveSubscriptionStatus({ tenantActivo: activo, fechaExpiracion: pagadoHasta }),
          paypalCustomerId: null,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: tenant.id,
          accion: "MODIFICAR",
          entidad: "TenantInvoice",
          entidadId: invoice.id,
          resumen: "Pago de la suscripción",
          detalle: `Se confirmó el pago de ${invoice.moneda} ${Number(invoice.total ?? invoice.monto).toFixed(2)} por el plan ${paquete.nombre} (${invoice.periodoPlan}). Vigente hasta ${pagadoHasta.toISOString().slice(0, 10)}.`,
        },
      });
    }

    return { aplicado: claimed.count > 0, tenantId: tenant.id, tenantSlug: tenant.slug, userId: admin?.id };
  }, { timeout: 30_000 });

  return { success: true, ...result };
}
