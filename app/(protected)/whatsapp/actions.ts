"use server";

import { randomBytes, randomInt, timingSafeEqual } from "crypto";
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
import { cookies, headers } from "next/headers";

async function assertCanEditWhatsapp() {
  const permisos = await getSessionPermisos();
  if (!permisos?.includes("editar_tenant")) {
    throw new Error("No tienes permiso para configurar WhatsApp.");
  }
}

const SIGNUP_COOKIE = "wa_signup";
const SIGNUP_TTL_SECONDS = 15 * 60;

type SignupCookie = { state: string; tenantId: string; redirectUri: string };

/**
 * redirect_uri explícito del diálogo de Meta. Debe estar EXACTAMENTE en "Valid OAuth Redirect URIs"
 * de la app. Se usa el mismo valor al intercambiar el code, por eso ya no hay que adivinarlo.
 */
async function getSignupRedirectUri() {
  const override = process.env.META_WHATSAPP_REDIRECT_URI?.trim();
  if (override) return override;

  const requestHeaders = await headers();
  const host = (requestHeaders.get("x-forwarded-host") || requestHeaders.get("host") || "").split(",")[0].trim();
  const isLocal = /^(localhost|127.0.0.1)(:d+)?$/.test(host) || host.endsWith(".localhost");
  const proto = isLocal ? (requestHeaders.get("x-forwarded-proto") || "http").split(",")[0].trim() : "https";
  return `${proto}://${host}/whatsapp`;
}

function getMetaDialogConfig() {
  const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID;
  const configId = process.env.NEXT_PUBLIC_META_WHATSAPP_CONFIG_ID;
  const version = process.env.META_GRAPH_VERSION || process.env.NEXT_PUBLIC_META_GRAPH_VERSION || "v21.0";
  if (!appId || !configId) {
    throw new Error("Configura NEXT_PUBLIC_META_APP_ID y NEXT_PUBLIC_META_WHATSAPP_CONFIG_ID.");
  }
  return { appId, configId, version };
}

/** Inicia Embedded Signup: guarda un state de un solo uso y devuelve la URL del diálogo de Meta. */
export async function startWhatsappEmbeddedSignup(): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    await assertCanEditWhatsapp();
    const { tenantId } = await getTenantContext();
    const { appId, configId, version } = getMetaDialogConfig();
    const redirectUri = await getSignupRedirectUri();
    const state = randomBytes(32).toString("hex");

    const cookie: SignupCookie = { state, tenantId, redirectUri };
    (await cookies()).set(SIGNUP_COOKIE, JSON.stringify(cookie), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SIGNUP_TTL_SECONDS,
    });

    const url = new URL(`https://www.facebook.com/${version}/dialog/oauth`);
    url.searchParams.set("client_id", appId);
    url.searchParams.set("config_id", configId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("override_default_response_type", "true");
    url.searchParams.set("extras", JSON.stringify({ setup: {} }));

    return { ok: true, url: url.toString() };
  } catch (error) {
    console.error("Error iniciando Embedded Signup de WhatsApp:", error);
    return { ok: false, error: errorMessage(error, "No se pudo iniciar la conexión con Meta.") };
  }
}

/** Valida y consume el state guardado al iniciar el flujo (protege contra CSRF y mezcla de tenants). */
async function consumeSignupState(state: unknown, tenantId: string): Promise<SignupCookie> {
  const raw = (await cookies()).get(SIGNUP_COOKIE)?.value;
  (await cookies()).delete(SIGNUP_COOKIE);
  if (!raw || typeof state !== "string" || !state) {
    throw new Error("La sesión de conexión con Meta expiró. Haz clic en Conectar WhatsApp de nuevo.");
  }

  let stored: SignupCookie;
  try {
    stored = JSON.parse(raw) as SignupCookie;
  } catch {
    throw new Error("La sesión de conexión con Meta no es válida. Intenta de nuevo.");
  }

  const expected = Buffer.from(stored.state || "");
  const received = Buffer.from(state);
  if (expected.length !== received.length || !timingSafeEqual(expected, received) || stored.tenantId !== tenantId) {
    throw new Error("La respuesta de Meta no corresponde a esta sesión. Intenta conectar de nuevo.");
  }
  return stored;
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

    const { redirectUri } = await consumeSignupState(payload?.state, tenantId);
    const accessToken = await exchangeEmbeddedSignupCode(code, redirectUri);
    const normalized = normalizeEmbeddedSignupPayload(payload);

    // 2. Resolver y validar la WABA con el token del cliente (no confiar en lo que manda el navegador).
    let wabaId = normalized.wabaId;
    if (!wabaId) {
      const granted = await fetchGrantedWabaIds(accessToken);
      if (granted.length !== 1) {
        throw new Error(
          granted.length
            ? "Autorizaste más de una cuenta de WhatsApp Business. Vuelve a conectar y selecciona solo la de esta clínica."
            : "Meta no devolvió ninguna cuenta de WhatsApp Business autorizada. Intenta conectar de nuevo."
        );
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
      throw new Error(
        !normalized.phoneNumberId && phoneNumbers.length > 1
          ? "La cuenta de WhatsApp Business autorizada tiene varios números. Contacta a soporte para elegir cuál conectar."
          : "No se encontró un número válido en la cuenta de WhatsApp Business autorizada."
      );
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

    const { code: _omitCode, state: _omitState, ...safePayload } = payload;
    void _omitCode;
    void _omitState;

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
