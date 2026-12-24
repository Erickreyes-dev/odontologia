"use server";

import { precioDelPeriodo, type PeriodoPlan } from "@/lib/precio-paquete";
import { PermissionError, requirePermission } from "@/lib/authz";
import { getSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { createPaypalOrder } from "@/lib/paypal";
import { finalizeSubscriptionPayment } from "@/lib/onboarding-payment";
import { pagaditoActivo } from "@/lib/pagadito";
import { abrirPagoPagadito, revisarPagoPagadito, type EstadoFactura } from "@/lib/pagos-pagadito";
import { buildTenantPublicUrl } from "@/lib/tenant-url";
import type { DatosTransferencia } from "@/lib/bancos";
import { hayPagoEnCurso, registrarTransferencia } from "@/lib/transferencias";
import { randomUUID } from "crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { resolveSubscriptionStatus } from "@/lib/subscription-status";

// Checkout abierto pero sin pagar: no es una cuenta por cobrar, así que no cuenta como "pendiente".
const CHECKOUT_STARTED = "iniciada";

const PERIODOS: PeriodoPlan[] = ["mensual", "trimestral", "semestral", "anual"];
const opcional = (largo: number) => z.string().trim().max(largo, "Uno de los datos es demasiado largo").optional();
const esquemaFacturacion = z.object({
  facturarNombre: z.string().trim().min(1, "Escribe a nombre de quién va la factura").max(150, "El nombre es demasiado largo"),
  facturarCorreo: z.string().trim().email("Escribe un correo válido para la factura").max(150, "El correo es demasiado largo"),
  facturarTelefono: opcional(30),
  facturarTaxId: opcional(40),
  facturarDireccion: opcional(255),
  facturarCiudad: opcional(80),
  facturarPais: opcional(80),
  facturarPostal: opcional(20),
});
type BillingProfileInput = z.infer<typeof esquemaFacturacion>;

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

/** Comprueba el plan y los datos de facturación, los guarda en la clínica y arma la factura que se va a cobrar. */
async function prepararFactura(periodoPlan: PeriodoPlan, paqueteId: string, entrada: BillingProfileInput) {
  const session = await requirePermission("editar_tenant");
  if (!session.TenantId) return { error: "Tu sesión no pertenece a una clínica." };

  const revisados = esquemaFacturacion.safeParse(entrada);
  if (!revisados.success) return { error: revisados.error.issues[0]?.message ?? "Revisa los datos de facturación." };
  if (!PERIODOS.includes(periodoPlan)) return { error: "Elige cada cuánto quieres pagar." };

  const [tenant, paquete] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: session.TenantId }, select: { id: true, slug: true, telefono: true, paisCodigo: true, activo: true } }),
    prisma.paquete.findFirst({ where: { id: String(paqueteId), activo: true } }),
  ]);
  if (!tenant) return { error: "No encontramos tu clínica." };
  if (!tenant.activo) return { error: "Tu clínica está desactivada. Escríbenos antes de pagar para reactivarla." };
  if (!paquete) return { error: "Ese plan ya no está disponible. Elige otro." };
  if (await hayPagoEnCurso(tenant.id)) return { error: "Ya tienes un pago en revisión. Espera a que se confirme para no pagar dos veces." };

  const datos = revisados.data;
  await prisma.tenant.update({
    where: { id: tenant.id },
    data: { contactoNombre: datos.facturarNombre.slice(0, 120), contactoCorreo: datos.facturarCorreo, telefono: datos.facturarTelefono?.slice(0, 20) || tenant.telefono },
  });

  const monto = precioDelPeriodo(paquete, periodoPlan);
  return {
    tenant,
    usuario: session.User,
    // El plan elegido queda en la factura y solo se aplica a la clínica cuando la pasarela confirma el pago.
    factura: {
      tenantId: tenant.id,
      paqueteId: paquete.id,
      periodoPlan,
      monto,
      subtotal: monto,
      impuesto: 0,
      total: monto,
      numeroFactura: `INV-${Date.now()}`,
      descripcion: `Plan ${paquete.nombre} (${periodoPlan})`,
      ...datos,
    },
  };
}

const alFallar = (error: unknown, pasarela: string) => {
  if (error instanceof PermissionError) return { success: false as const, error: error.message };
  console.error(`No se pudo iniciar el pago con ${pasarela}:`, error);
  return { success: false as const, error: `No pudimos abrir el pago con ${pasarela}. Intenta de nuevo en un momento.` };
};

export async function createPaypalSdkOrderForPlan(periodoPlan: PeriodoPlan, paqueteId: string, datos: BillingProfileInput) {
  try {
    const preparada = await prepararFactura(periodoPlan, paqueteId, datos);
    if (!preparada.factura) return { success: false as const, error: preparada.error };
    const { factura, tenant } = preparada;
    const order = await createPaypalOrder(factura.monto, factura.descripcion, tenant.slug);
    await prisma.tenantInvoice.create({
      data: { ...factura, id: randomUUID(), moneda: "USD", estado: CHECKOUT_STARTED, paypalOrderId: String(order.id) },
    });
    return { success: true as const, orderId: String(order.id) };
  } catch (error) {
    return alFallar(error, "PayPal");
  }
}

/** Abre el cobro con tarjeta. Devuelve la página de Pagadito a la que hay que ir. */
export async function pagarConTarjeta(periodoPlan: PeriodoPlan, paqueteId: string, datos: BillingProfileInput) {
  try {
    await requirePermission("editar_tenant");
    if (!pagaditoActivo()) return { success: false as const, error: "El pago con tarjeta todavía no está disponible." };
    const preparada = await prepararFactura(periodoPlan, paqueteId, datos);
    if (!preparada.factura) return { success: false as const, error: preparada.error };
    const { enlace } = await abrirPagoPagadito(preparada.factura, buildTenantPublicUrl(preparada.tenant.slug));
    return { success: true as const, enlace };
  } catch (error) {
    return alFallar(error, "tarjeta");
  }
}

/** Anota la transferencia que hizo la clínica. El plan se activa cuando el administrador del sitio la confirma. */
export async function pagarConTransferencia(periodoPlan: PeriodoPlan, paqueteId: string, datos: BillingProfileInput, transferencia: DatosTransferencia) {
  try {
    const preparada = await prepararFactura(periodoPlan, paqueteId, datos);
    if (!preparada.factura) return { success: false as const, error: preparada.error };
    const resultado = await registrarTransferencia(preparada.factura, transferencia, preparada.usuario);
    if (resultado.success) revalidatePath("/billing");
    return resultado;
  } catch (error) {
    return alFallar(error, "transferencia");
  }
}

/** Cómo va un pago con tarjeta de esta clínica. Lo consulta la pantalla mientras espera la confirmación. */
export async function consultarPago(factura: string): Promise<EstadoFactura | null> {
  const session = await requirePermission("editar_tenant");
  if (!session.TenantId) return null;
  try {
    return await revisarPagoPagadito(String(factura), session.TenantId);
  } catch (error) {
    console.error("No se pudo consultar el pago:", error instanceof Error ? error.message : error);
    return "verificando";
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
