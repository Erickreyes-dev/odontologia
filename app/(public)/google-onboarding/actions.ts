"use server";

import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { crearClinicaDePrueba, diasDePrueba, esquemaDatosClinica, slugLibre, type DatosClinica } from "@/lib/alta-clinica";
import { resolveCurrencyByCountry } from "@/lib/country-currency";
import { aplicarPago, finalizeSubscriptionPayment } from "@/lib/onboarding-payment";
import { pagaditoActivo } from "@/lib/pagadito";
import { abrirPagoPagadito, revisarPagoPagadito } from "@/lib/pagos-pagadito";
import { createPaypalOrderWithContext, getPaypalApprovalLink } from "@/lib/paypal";
import { precioDelPeriodo } from "@/lib/precio-paquete";
import { prisma } from "@/lib/prisma";
import { iniciarSesionDe } from "@/lib/session";
import { resolveTenantSlugFromHost } from "@/lib/tenant-host";
import { buildTenantPublicUrl } from "@/lib/tenant-url";
import type { CuentaParaPagar, DatosTransferencia } from "@/lib/bancos";
import { cuentasParaPagar, hayPagoEnCurso, registrarTransferencia } from "@/lib/transferencias";

type OnboardingRegisterResult =
  | { success: true; tenantUrl: string; alreadyExists?: boolean; requiresPayment?: false }
  | { success: true; requiresPayment: true; approveLink: string }
  | { success: true; enRevision: true }
  | { success: false; error: string };

const PAGO_DE_OTRA_CUENTA = "Este pago se hizo con otra cuenta de Google. Elige la misma con la que empezaste.";

/** Error con un texto pensado para la persona. Los demás se anotan y se muestra un mensaje general. */
class AvisoAlVisitante extends Error {}

function mensajeDeError(error: unknown, general: string) {
  if (error instanceof AvisoAlVisitante) return error.message;
  console.error(general, error);
  return general;
}

async function verifyGoogleCredential(credential: string) {
  const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, { cache: "no-store" });
  if (!response.ok) throw new AvisoAlVisitante("Tu sesión de Google venció. Vuelve a elegir tu cuenta.");
  const tokenInfo = await response.json();

  if (!process.env.GOOGLE_CLIENT_ID || tokenInfo.aud !== process.env.GOOGLE_CLIENT_ID) {
    throw new AvisoAlVisitante("No pudimos confirmar tu cuenta de Google. Vuelve a elegirla.");
  }
  if (tokenInfo.email_verified !== "true") {
    throw new AvisoAlVisitante("Tu cuenta de Google debe tener el correo confirmado.");
  }

  return {
    email: String(tokenInfo.email).toLowerCase(),
    name: String(tokenInfo.name ?? tokenInfo.email.split("@")[0]),
    sub: String(tokenInfo.sub),
  };
}

function getPublicOnboardingReturnBaseUrl() {
  const appUrl =
    process.env.PLATFORM_PUBLIC_URL?.trim()
    || process.env.NEXT_PUBLIC_APP_URL?.trim()
    || process.env.NEXT_PUBLIC_PLATFORM_URL?.trim()
    || "http://localhost:3000";

  return appUrl.replace(/\/$/, "");
}

async function preparePendingCheckout(params: {
  tenantId: string;
  paqueteId: string;
  periodoPlan: "mensual" | "trimestral" | "semestral" | "anual";
  packageName: string;
  amount: number;
  payerName: string;
  payerEmail: string;
  paisCodigo: string;
  conTarjeta: boolean;
  transferencia?: DatosTransferencia;
}): Promise<OnboardingRegisterResult> {
  await prisma.tenantInvoice.updateMany({
    where: { tenantId: params.tenantId, estado: "pendiente" },
    data: { estado: "cancelada" },
  });

  const factura = {
    tenantId: params.tenantId,
    paqueteId: params.paqueteId,
    periodoPlan: params.periodoPlan,
    monto: params.amount,
    subtotal: params.amount,
    impuesto: 0,
    total: params.amount,
    // El prefijo distingue el alta de una renovación: de vuelta de Pagadito, quien se registra todavía no tiene sesión.
    numeroFactura: `PRE-${Date.now()}`,
    facturarNombre: params.payerName,
    facturarCorreo: params.payerEmail,
    facturarPais: params.paisCodigo,
    descripcion: `Pre-suscripción ${params.packageName} (${params.periodoPlan})`,
  };
  const returnBaseUrl = getPublicOnboardingReturnBaseUrl();
  if (params.transferencia) {
    const resultado = await registrarTransferencia(factura, params.transferencia, "Nuevo, se registró con Google");
    return resultado.success ? { success: true, enRevision: true } : resultado;
  }
  if (params.conTarjeta) return { success: true, requiresPayment: true, approveLink: (await abrirPagoPagadito(factura, returnBaseUrl)).enlace };

  const pendingInvoice = await prisma.tenantInvoice.create({ data: { ...factura, id: randomUUID(), moneda: "USD", estado: "pendiente" } });
  const order = await createPaypalOrderWithContext(
    params.amount,
    `Plan ${params.packageName} (${params.periodoPlan})`,
    {
      customId: params.tenantId,
      invoiceId: pendingInvoice.id.slice(0, 32),
      returnUrl: `${returnBaseUrl}/registro-clinica?paypal=success`,
      cancelUrl: `${returnBaseUrl}/registro-clinica?paypal=cancelled`,
    },
  );

  const approveLink = getPaypalApprovalLink(order);
  if (!approveLink) throw new Error("PayPal no devolvió enlace de aprobación");

  await prisma.tenantInvoice.update({
    where: { id: pendingInvoice.id },
    data: { paypalOrderId: order.id },
  });

  return { success: true, requiresPayment: true, approveLink };
}

async function findGoogleUserByEmail(email: string) {
  return prisma.usuarios.findFirst({
    where: {
      tenant: { activo: true },
      activo: true,
      tenantId: { not: null },
      OR: [
        { correo: email },
        { Empleados: { correo: email } },
      ],
    },
    orderBy: {
      createAt: "asc",
    },
    select: { id: true, tenant: { select: { slug: true } } },
  });
}

async function resolveTenantSlugForGoogle() {
  const requestHeaders = await headers();
  const slugFromHeader = requestHeaders.get("x-tenant-slug")?.trim().toLowerCase();
  if (slugFromHeader) return slugFromHeader;
  return resolveTenantSlugFromHost(requestHeaders.get("host"));
}

async function findUserForTenantGoogleLogin(email: string, tenantSlug?: string | null) {
  if (!tenantSlug) return null;

  return prisma.usuarios.findFirst({
    where: {
      tenant: { slug: tenantSlug, activo: true },
      activo: true,
      OR: [
        { correo: email },
        { Empleados: { correo: email } },
      ],
    },
    select: { id: true, tenant: { select: { slug: true } } },
  });
}

export async function registerTenantWithGoogle(input: DatosClinica & { credential: string; conTarjeta?: boolean; transferencia?: DatosTransferencia }): Promise<OnboardingRegisterResult> {
  try {
    if (!input.credential) return { success: false, error: "Elige tu cuenta de Google para continuar" };
    const identity = await verifyGoogleCredential(input.credential);

    const cuenta = await findGoogleUserByEmail(identity.email);
    if (cuenta?.tenant) {
      await iniciarSesionDe(cuenta.id);
      return { success: true, tenantUrl: buildTenantPublicUrl(cuenta.tenant.slug), alreadyExists: true };
    }

    const revisados = esquemaDatosClinica.safeParse(input);
    if (!revisados.success) return { success: false, error: revisados.error.issues[0]?.message ?? "Revisa los datos" };
    const datos = revisados.data;

    const paquete = await prisma.paquete.findFirst({ where: { id: datos.packageId, activo: true } });
    if (!paquete) return { success: false, error: "Ese plan ya no está disponible. Elige otro." };

    if (diasDePrueba(paquete)) {
      const { clinica, usuario } = await crearClinicaDePrueba({
        datos,
        paquete,
        contacto: { nombre: identity.name, correo: identity.email },
        // Nadie conoce esta contraseña: se entra con Google, o se crea una con "Olvidé mi contraseña".
        contrasena: await bcrypt.hash(randomUUID(), 10),
        proveedor: "google",
      });
      await iniciarSesionDe(usuario.id);
      return { success: true, tenantUrl: buildTenantPublicUrl(clinica.slug) };
    }

    // Con pago previo, la clínica queda reservada y sin acceso hasta que se confirme el pago.
    const pendiente = await prisma.tenant.findFirst({
      where: { contactoCorreo: identity.email, authProvider: "google", activo: false, estado: "pendiente_pago", usuarios: { none: {} } },
      orderBy: { createAt: "desc" },
      select: { id: true },
    });
    if (pendiente) {
      if (await hayPagoEnCurso(pendiente.id)) return { success: false, error: "Ya recibimos un pago tuyo y se está verificando. Te avisaremos por correo cuando tu clínica esté lista." };
    }
    const reserva = {
      nombre: datos.consultorioNombre,
      plan: paquete.nombre,
      paqueteId: paquete.id,
      maxUsuarios: paquete.maxUsuarios,
      periodoPlan: datos.periodoPlan,
      contactoNombre: identity.name.slice(0, 120),
      contactoCorreo: identity.email,
      odontologia: datos.odontologia,
      teamSize: datos.teamSize,
      paisCodigo: datos.paisCodigo,
      monedaCodigo: resolveCurrencyByCountry(datos.paisCodigo).currency,
      proximoPago: null,
      trialEndsAt: null,
      fechaExpiracion: null,
      estado: "pendiente_pago",
      activo: false,
    };
    const tenantId = pendiente?.id ?? randomUUID();
    if (pendiente) await prisma.tenant.update({ where: { id: tenantId }, data: reserva });
    else await prisma.tenant.create({ data: { ...reserva, id: tenantId, slug: await slugLibre(datos.consultorioNombre), authProvider: "google" } });

    return await preparePendingCheckout({
      tenantId,
      paqueteId: paquete.id,
      periodoPlan: datos.periodoPlan,
      packageName: paquete.nombre,
      amount: precioDelPeriodo(paquete, datos.periodoPlan),
      payerName: identity.name,
      payerEmail: identity.email,
      paisCodigo: datos.paisCodigo,
      conTarjeta: input.conTarjeta === true && pagaditoActivo(),
      transferencia: input.transferencia,
    });
  } catch (error) {
    return { success: false, error: mensajeDeError(error, "No pudimos crear la clínica. Intenta de nuevo en un momento.") };
  }
}

/** Las cuentas bancarias solo se muestran a quien ya se identificó y va a pagar. */
export async function cuentasParaTransferir(credential: string): Promise<{ success: true; cuentas: CuentaParaPagar[] } | { success: false; error: string }> {
  try {
    await verifyGoogleCredential(credential);
    return { success: true, cuentas: await cuentasParaPagar() };
  } catch (error) {
    return { success: false, error: mensajeDeError(error, "No pudimos abrir el pago por transferencia. Intenta de nuevo.") };
  }
}

export async function loginGoogleExistingTenant(credential: string, slugPreferido?: string): Promise<{ success: true; exists: boolean; tenantUrl?: string } | { success: false; error: string }> {
  try {
    if (!credential) return { success: false, error: "Elige tu cuenta de Google para continuar" };
    const identity = await verifyGoogleCredential(credential);
    const cuenta = (await findUserForTenantGoogleLogin(identity.email, slugPreferido || (await resolveTenantSlugForGoogle()))) ?? (await findGoogleUserByEmail(identity.email));
    if (!cuenta?.tenant) return { success: true, exists: false };

    await iniciarSesionDe(cuenta.id);
    return { success: true, exists: true, tenantUrl: buildTenantPublicUrl(cuenta.tenant.slug) };
  } catch (error) {
    return { success: false, error: mensajeDeError(error, "No pudimos validar tu cuenta de Google. Intenta de nuevo.") };
  }
}

/** Un pago con tarjeta puede tardar en confirmarse ("esperando") o no haberse completado ("sinPago"). */
async function confirmarTarjeta(factura: string, correo: string) {
  const invoice = await prisma.tenantInvoice.findFirst({ where: { id: factura, pasarela: "pagadito" } });
  if (!invoice || invoice.facturarCorreo?.toLowerCase() !== correo) return "ajeno" as const;
  const estado = await revisarPagoPagadito(invoice.id);
  if (estado === "pagada") return aplicarPago(invoice, null);
  return estado === "iniciada" || estado === "verificando" || estado === "en_revision" ? ("esperando" as const) : ("sinPago" as const);
}

type FinDelRegistro = { success: true; tenantUrl: string } | { success: false; error: string; situacion?: "esperando" | "sinPago" };

export async function finalizeGoogleOnboardingPayment(orderId: string, credential: string, conTarjeta = false): Promise<FinDelRegistro> {
  try {
    if (!orderId) return { success: false, error: "No encontramos el pago. Vuelve a intentarlo desde el plan." };
    if (!credential) return { success: false, error: "Elige tu cuenta de Google para terminar de activar la clínica" };

    const identity = await verifyGoogleCredential(credential);
    const provisioning = conTarjeta ? await confirmarTarjeta(String(orderId), identity.email) : await finalizeSubscriptionPayment(orderId);
    if (provisioning === "ajeno") return { success: false, error: PAGO_DE_OTRA_CUENTA };
    if (typeof provisioning === "string") return { success: false, error: "", situacion: provisioning };
    if (!provisioning.success || !provisioning.userId) {
      return { success: false, error: provisioning.error ?? "No pudimos activar la clínica. Escríbenos y lo revisamos." };
    }

    const cuenta = await prisma.usuarios.findUnique({
      where: { id: provisioning.userId },
      select: { id: true, correo: true, tenant: { select: { slug: true } } },
    });
    if (!cuenta?.tenant || cuenta.correo?.toLowerCase() !== identity.email) {
      return { success: false, error: PAGO_DE_OTRA_CUENTA };
    }

    await iniciarSesionDe(cuenta.id);
    return { success: true, tenantUrl: buildTenantPublicUrl(cuenta.tenant.slug) };
  } catch (error) {
    return { success: false, error: mensajeDeError(error, "No pudimos terminar de activar la clínica. Si ya pagaste, escríbenos y lo resolvemos.") };
  }
}
