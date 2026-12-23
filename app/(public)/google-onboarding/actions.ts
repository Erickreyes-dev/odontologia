"use server";

import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { crearClinicaDePrueba, diasDePrueba, esquemaDatosClinica, slugLibre, type DatosClinica } from "@/lib/alta-clinica";
import { resolveCurrencyByCountry } from "@/lib/country-currency";
import { finalizeSubscriptionPayment } from "@/lib/onboarding-payment";
import { createPaypalOrderWithContext, getPaypalApprovalLink } from "@/lib/paypal";
import { precioDelPeriodo } from "@/lib/precio-paquete";
import { prisma } from "@/lib/prisma";
import { iniciarSesionDe } from "@/lib/session";
import { resolveTenantSlugFromHost } from "@/lib/tenant-host";
import { buildTenantPublicUrl } from "@/lib/tenant-url";

type OnboardingRegisterResult =
  | { success: true; tenantUrl: string; alreadyExists?: boolean; requiresPayment?: false }
  | { success: true; requiresPayment: true; approveLink: string }
  | { success: false; error: string };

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
}) {
  await prisma.tenantInvoice.updateMany({
    where: { tenantId: params.tenantId, estado: "pendiente" },
    data: { estado: "cancelada" },
  });

  const pendingInvoice = await prisma.tenantInvoice.create({
    data: {
      id: randomUUID(),
      tenantId: params.tenantId,
      paqueteId: params.paqueteId,
      periodoPlan: params.periodoPlan,
      monto: params.amount,
      subtotal: params.amount,
      impuesto: 0,
      total: params.amount,
      moneda: "USD",
      estado: "pendiente",
      numeroFactura: `PRE-${Date.now()}`,
      facturarNombre: params.payerName,
      facturarCorreo: params.payerEmail,
      facturarPais: params.paisCodigo,
      descripcion: `Pre-suscripción ${params.packageName} (${params.periodoPlan})`,
    },
  });

  const returnBaseUrl = getPublicOnboardingReturnBaseUrl();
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

  return approveLink;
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

export async function registerTenantWithGoogle(input: DatosClinica & { credential: string }): Promise<OnboardingRegisterResult> {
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

    // Con pago previo, la clínica queda reservada y sin acceso hasta que PayPal confirme.
    const pendiente = await prisma.tenant.findFirst({
      where: { contactoCorreo: identity.email, authProvider: "google", activo: false, estado: "pendiente_pago", usuarios: { none: {} } },
      orderBy: { createAt: "desc" },
      select: { id: true },
    });
    const reserva = {
      nombre: datos.consultorioNombre,
      plan: paquete.nombre,
      paqueteId: paquete.id,
      maxUsuarios: paquete.maxUsuarios,
      periodoPlan: datos.periodoPlan,
      contactoNombre: identity.name.slice(0, 120),
      contactoCorreo: identity.email,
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

    const approveLink = await preparePendingCheckout({
      tenantId,
      paqueteId: paquete.id,
      periodoPlan: datos.periodoPlan,
      packageName: paquete.nombre,
      amount: precioDelPeriodo(paquete, datos.periodoPlan),
      payerName: identity.name,
      payerEmail: identity.email,
      paisCodigo: datos.paisCodigo,
    });
    return { success: true, requiresPayment: true, approveLink };
  } catch (error) {
    return { success: false, error: mensajeDeError(error, "No pudimos crear la clínica. Intenta de nuevo en un momento.") };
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

export async function finalizeGoogleOnboardingPayment(orderId: string, credential: string): Promise<{ success: true; tenantUrl: string } | { success: false; error: string }> {
  try {
    if (!orderId) return { success: false, error: "No encontramos el pago. Vuelve a intentarlo desde el plan." };
    if (!credential) return { success: false, error: "Elige tu cuenta de Google para terminar de activar la clínica" };

    const identity = await verifyGoogleCredential(credential);
    const provisioning = await finalizeSubscriptionPayment(orderId);
    if (!provisioning.success || !provisioning.userId) {
      return { success: false, error: provisioning.error ?? "No pudimos activar la clínica. Escríbenos y lo revisamos." };
    }

    const cuenta = await prisma.usuarios.findUnique({
      where: { id: provisioning.userId },
      select: { id: true, correo: true, tenant: { select: { slug: true } } },
    });
    if (!cuenta?.tenant || cuenta.correo?.toLowerCase() !== identity.email) {
      return { success: false, error: "Este pago se hizo con otra cuenta de Google. Elige la misma con la que empezaste." };
    }

    await iniciarSesionDe(cuenta.id);
    return { success: true, tenantUrl: buildTenantPublicUrl(cuenta.tenant.slug) };
  } catch (error) {
    return { success: false, error: mensajeDeError(error, "No pudimos terminar de activar la clínica. Si ya pagaste, escríbenos y lo resolvemos.") };
  }
}
