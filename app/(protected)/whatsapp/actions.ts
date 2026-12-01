"use server";

import { randomInt } from "crypto";
import { getSessionPermisos } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";
import { Prisma } from "@/lib/generated/prisma";
import {
  EmbeddedSignupPayload,
  ensureNotificationTemplate,
  exchangeEmbeddedSignupCode,
  fetchGrantedWabaIds,
  fetchWabaPhoneNumbers,
  normalizeEmbeddedSignupPayload,
  registerPhoneNumber,
  subscribeAppToWaba,
  unsubscribeAppFromWaba,
} from "@/lib/meta-whatsapp";
import { decryptSecret, encryptSecret } from "@/lib/whatsapp-crypto";
import { sendTenantWhatsappTextMessage } from "@/lib/tenant-whatsapp";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

async function assertCanEditWhatsapp() {
  const permisos = await getSessionPermisos();
  if (!permisos?.includes("editar_tenant")) {
    throw new Error("No tienes permiso para configurar WhatsApp.");
  }
}

/** Solo se acepta como redirect_uri una URL https de nuestro dominio (o localhost en desarrollo). */
function normalizeDomain(value: string | null | undefined) {
  return (value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .split("/")[0]
    .split(":")[0]
    .replace(/^\./, "")
    .replace(/^www\./, "");
}

/**
 * Solo se acepta como redirect_uri una URL de nuestro propio sitio: el host de la petición actual
 * (la página que abrió el diálogo de Meta) o el dominio raíz configurado.
 */
function sanitizeSignupPageUrl(value: unknown) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    const hostname = normalizeDomain(url.hostname);
    const requestHost = normalizeDomain(headers().get("x-forwarded-host") || headers().get("host"));
    const allowed = [requestHost, normalizeDomain(process.env.ROOT_DOMAIN), normalizeDomain(process.env.NEXT_PUBLIC_APP_URL)].filter(Boolean);
    const isLocal = hostname === "localhost" || hostname.endsWith(".localhost");
    const isOwnDomain = allowed.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
    if (!isLocal && (url.protocol !== "https:" || !isOwnDomain)) {
      console.warn("Embedded Signup: pageUrl descartada", { pageUrl: value, allowed });
      return null;
    }
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function getWhatsappConnection() {
  const { tenantId } = await getTenantContext();
  return prisma.whatsappConnection.findFirst({
    where: { tenantId, status: { not: "deleted" } },
    orderBy: { updateAt: "desc" },
  });
}

export async function completeWhatsappEmbeddedSignup(
  payload: EmbeddedSignupPayload
): Promise<{ ok: true; warnings: string[] } | { ok: false; error: string }> {
  try {
    await assertCanEditWhatsapp();
    const { tenantId } = await getTenantContext();

    // 1. El code es obligatorio: es la única prueba de que el administrador autorizó sus activos en Meta.
    const code = typeof payload?.code === "string" ? payload.code.trim() : "";
    if (!code) throw new Error("Meta no devolvió el código de autorización. Intenta conectar de nuevo.");

    const accessToken = await exchangeEmbeddedSignupCode(code, sanitizeSignupPageUrl(payload.pageUrl));
    const normalized = normalizeEmbeddedSignupPayload(payload);

    // 2. Resolver y validar la WABA con el token del cliente (no confiar en lo que manda el navegador).
    let wabaId = normalized.wabaId;
    if (!wabaId) {
      const granted = await fetchGrantedWabaIds(accessToken);
      if (granted.length !== 1) {
        throw new Error("No se pudo identificar la cuenta de WhatsApp Business autorizada. Intenta conectar de nuevo.");
      }
      wabaId = granted[0];
    }

    // Esta llamada falla si el token del cliente no tiene acceso a la WABA indicada.
    const phoneNumbers = await fetchWabaPhoneNumbers(wabaId, accessToken);
    const phone = normalized.phoneNumberId
      ? phoneNumbers.find((item) => item.id === normalized.phoneNumberId)
      : phoneNumbers.length === 1
        ? phoneNumbers[0]
        : undefined;

    if (!phone) {
      throw new Error("El número seleccionado no pertenece a la cuenta de WhatsApp Business autorizada.");
    }

    // 3. Un número solo puede estar activo en una clínica.
    const takenByOtherTenant = await prisma.whatsappConnection.findFirst({
      where: { phoneNumberId: phone.id, status: "connected", tenantId: { not: tenantId } },
      select: { id: true },
    });
    if (takenByOtherTenant) {
      throw new Error("Este número de WhatsApp ya está conectado a otra clínica.");
    }

    // 4. Pasos posteriores al signup exigidos por Meta.
    const warnings: string[] = [];
    let webhookSubscribedAt: Date | null = null;
    let phoneRegisteredAt: Date | null = null;
    let template: { name: string; language: string; status: string } | null = null;

    try {
      await subscribeAppToWaba(wabaId, accessToken);
      webhookSubscribedAt = new Date();
    } catch (error) {
      warnings.push(`Webhooks: ${errorMessage(error, "no se pudo suscribir la app.")}`);
    }

    const previous = await prisma.whatsappConnection.findUnique({
      where: { tenantId_phoneNumberId: { tenantId, phoneNumberId: phone.id } },
      select: { registrationPin: true },
    });
    const pin = decryptSecret(previous?.registrationPin) || String(randomInt(0, 1_000_000)).padStart(6, "0");

    try {
      await registerPhoneNumber(phone.id, pin, accessToken);
      phoneRegisteredAt = new Date();
    } catch (error) {
      warnings.push(`Registro del número: ${errorMessage(error, "no se pudo registrar el número.")}`);
    }

    try {
      template = await ensureNotificationTemplate(wabaId, accessToken);
    } catch (error) {
      warnings.push(`Plantilla de notificaciones: ${errorMessage(error, "no se pudo crear.")}`);
    }

    const { code: _omitCode, pageUrl: _omitPageUrl, ...safePayload } = payload;
    void _omitCode;
    void _omitPageUrl;

    const data = {
      businessAccountId: normalized.businessAccountId ?? "",
      wabaId,
      displayPhone: phone.display_phone_number,
      verifiedName: phone.verified_name,
      qualityRating: phone.quality_rating,
      messagingLimit: phone.messaging_limit_tier,
      status: "connected",
      accessToken: encryptSecret(accessToken),
      registrationPin: encryptSecret(pin),
      webhookSubscribedAt,
      phoneRegisteredAt,
      setupError: warnings.length ? warnings.join("\n") : null,
      templateName: template?.name ?? null,
      templateLanguage: template?.language ?? null,
      templateStatus: template?.status ?? null,
      rawSignupPayload: safePayload as Prisma.InputJsonValue,
      rawPhonePayload: phone as Prisma.InputJsonValue,
    };

    await prisma.$transaction([
      // Solo una conexión activa por clínica.
      prisma.whatsappConnection.updateMany({
        where: { tenantId, status: "connected", phoneNumberId: { not: phone.id } },
        data: { status: "disconnected", disconnectedAt: new Date(), accessToken: null },
      }),
      prisma.whatsappConnection.upsert({
        where: { tenantId_phoneNumberId: { tenantId, phoneNumberId: phone.id } },
        create: { tenantId, phoneNumberId: phone.id, ...data },
        update: { ...data, disconnectedAt: null, connectedAt: new Date() },
      }),
    ]);

    revalidatePath("/whatsapp");
    return { ok: true, warnings };
  } catch (error) {
    console.error("Error completando Embedded Signup de WhatsApp:", error);
    return { ok: false, error: errorMessage(error, "No se pudo completar la conexión de WhatsApp.") };
  }
}

export async function disconnectWhatsappConnection(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertCanEditWhatsapp();
    const { tenantId } = await getTenantContext();

    const connections = await prisma.whatsappConnection.findMany({
      where: { tenantId, status: "connected" },
      select: { wabaId: true, accessToken: true },
    });

    for (const connection of connections) {
      const token = decryptSecret(connection.accessToken);
      if (!token) continue;
      try {
        await unsubscribeAppFromWaba(connection.wabaId, token);
      } catch (error) {
        console.error("No se pudo quitar la suscripción de webhooks de la WABA:", error);
      }
    }

    await prisma.whatsappConnection.updateMany({
      where: { tenantId, status: "connected" },
      data: { status: "disconnected", disconnectedAt: new Date(), accessToken: null },
    });

    revalidatePath("/whatsapp");
    return { ok: true };
  } catch (error) {
    console.error("Error desconectando WhatsApp:", error);
    return { ok: false, error: errorMessage(error, "No se pudo desconectar WhatsApp.") };
  }
}

export async function sendWhatsappTestMessage(input: { to: string; message: string }) {
  try {
    await assertCanEditWhatsapp();

    const message = input.message?.trim();
    if (!message) return { success: false as const, error: "El mensaje de prueba no puede estar vacío." };

    return await sendTenantWhatsappTextMessage({ to: input.to, body: message });
  } catch (error) {
    console.error("Error enviando mensaje de prueba por WhatsApp:", error);
    return { success: false as const, error: errorMessage(error, "No se pudo enviar el mensaje de prueba.") };
  }
}
