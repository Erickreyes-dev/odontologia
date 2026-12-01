import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";
import {
  ensureNotificationTemplate,
  fetchTemplateStatus,
  getMetaSystemUserToken,
  MetaApiError,
  sendWhatsappTemplateMessage,
  sendWhatsappTextMessage,
} from "@/lib/meta-whatsapp";
import { decryptSecret } from "@/lib/whatsapp-crypto";

export type TenantWhatsappSendResult =
  | { success: true; via?: "text" | "template"; warning?: string }
  | { success: false; error: string };

const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Código de país y longitud máxima del número nacional (sin prefijo troncal). */
const COUNTRY_DIALING: Record<string, { code: string; nationalMax: number }> = {
  AR: { code: "54", nationalMax: 11 },
  BO: { code: "591", nationalMax: 8 },
  BR: { code: "55", nationalMax: 11 },
  CL: { code: "56", nationalMax: 9 },
  CO: { code: "57", nationalMax: 10 },
  CR: { code: "506", nationalMax: 8 },
  DO: { code: "1", nationalMax: 10 },
  EC: { code: "593", nationalMax: 9 },
  ES: { code: "34", nationalMax: 9 },
  GT: { code: "502", nationalMax: 8 },
  HN: { code: "504", nationalMax: 8 },
  MX: { code: "52", nationalMax: 10 },
  NI: { code: "505", nationalMax: 8 },
  PA: { code: "507", nationalMax: 8 },
  PE: { code: "51", nationalMax: 9 },
  PY: { code: "595", nationalMax: 9 },
  SV: { code: "503", nationalMax: 8 },
  US: { code: "1", nationalMax: 10 },
  UY: { code: "598", nationalMax: 8 },
  VE: { code: "58", nationalMax: 10 },
};

/**
 * Convierte el teléfono del paciente a formato internacional (solo dígitos) usando el país de la clínica
 * cuando el número fue guardado sin código de país (p. ej. "9999-9999" en Honduras -> "50499999999").
 */
export function toInternationalWhatsappPhone(phone: string, countryCode?: string | null) {
  const raw = phone.trim();
  if (!raw) return "";

  const hasInternationalPrefix = raw.startsWith("+") || raw.startsWith("00");
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("00")) digits = digits.slice(2);
  if (hasInternationalPrefix) return digits;

  const country = COUNTRY_DIALING[(countryCode || "HN").toUpperCase()];
  if (!country) return digits;

  const national = digits.replace(/^0+/, "");
  if (national.length <= country.nationalMax) return `${country.code}${national}`;
  return digits;
}

export function formatWhatsappMoney(amount: number, currency = "HNL") {
  return new Intl.NumberFormat("es-HN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatWhatsappDate(date: Date) {
  return new Intl.DateTimeFormat("es-HN", {
    dateStyle: "full",
    timeStyle: "short",
  }).format(date);
}

export function getConnectionAccessToken(connection: { accessToken: string | null }) {
  return decryptSecret(connection.accessToken) || getMetaSystemUserToken();
}

/**
 * Envía una notificación al paciente con la conexión de WhatsApp del tenant actual.
 * - Si el paciente escribió en las últimas 24h, se envía texto libre.
 * - Si no, se usa la plantilla de utilidad aprobada de la clínica.
 * - Si la plantilla aún no está aprobada, se intenta texto libre y se avisa que puede no entregarse.
 */
export async function sendTenantWhatsappTextMessage({
  to,
  recipientName,
  body,
}: {
  to?: string | null;
  recipientName?: string | null;
  body: string;
}): Promise<TenantWhatsappSendResult> {
  const { tenantId } = await getTenantContext();
  const [connection, tenant] = await Promise.all([
    prisma.whatsappConnection.findFirst({
      where: { tenantId, status: "connected" },
      orderBy: { updateAt: "desc" },
    }),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { nombre: true, paisCodigo: true } }),
  ]);

  if (!connection) {
    return { success: false, error: "No hay una conexión de WhatsApp activa para esta clínica." };
  }

  if (!to) {
    return { success: false, error: "El paciente no tiene teléfono registrado para WhatsApp." };
  }

  const accessToken = getConnectionAccessToken(connection);
  if (!accessToken) {
    return { success: false, error: "La conexión de WhatsApp no tiene credenciales. Vuelve a conectar WhatsApp." };
  }

  const recipient = toInternationalWhatsappPhone(to, tenant?.paisCodigo);
  if (!recipient) {
    return { success: false, error: "El número del paciente no es válido para WhatsApp." };
  }

  const name = recipientName?.trim() || "";
  const textBody = name ? `Hola ${name}.\n${body}` : body;

  try {
    const lastInbound = await prisma.whatsappMessage.findFirst({
      where: { connectionId: connection.id, phone: recipient, direction: "inbound" },
      orderBy: { createAt: "desc" },
      select: { createAt: true },
    });
    const insideWindow = Boolean(lastInbound && Date.now() - lastInbound.createAt.getTime() < CUSTOMER_SERVICE_WINDOW_MS);

    let templateStatus = connection.templateStatus;
    let templateName = connection.templateName;
    let templateLanguage = connection.templateLanguage;

    if (!insideWindow && templateStatus !== "APPROVED") {
      try {
        if (templateName && templateLanguage) {
          templateStatus = await fetchTemplateStatus(connection.wabaId, templateName, templateLanguage, accessToken);
        } else {
          const template = await ensureNotificationTemplate(connection.wabaId, accessToken);
          templateName = template.name;
          templateLanguage = template.language;
          templateStatus = template.status;
        }
        await prisma.whatsappConnection.update({
          where: { id: connection.id },
          data: { templateName, templateLanguage, templateStatus },
        });
      } catch (error) {
        console.error("No se pudo verificar la plantilla de WhatsApp:", error);
      }
    }

    const useTemplate = !insideWindow && templateStatus === "APPROVED" && templateName && templateLanguage;

    const response = useTemplate
      ? await sendWhatsappTemplateMessage({
          phoneNumberId: connection.phoneNumberId,
          to: recipient,
          templateName: templateName!,
          language: templateLanguage!,
          parameters: [name || "paciente", tenant?.nombre || "tu clínica", body],
          accessToken,
        })
      : await sendWhatsappTextMessage({
          phoneNumberId: connection.phoneNumberId,
          to: recipient,
          body: textBody,
          accessToken,
        });

    const metaMessageId = response.messages?.[0]?.id ?? null;
    await prisma.whatsappMessage.create({
      data: {
        tenantId,
        connectionId: connection.id,
        direction: "outbound",
        metaMessageId,
        phone: recipient,
        messageType: useTemplate ? "template" : "text",
        status: "accepted",
      },
    });

    if (!useTemplate && !insideWindow) {
      return {
        success: true,
        via: "text",
        warning:
          "La plantilla de notificaciones aún no está aprobada por Meta; si el paciente no te ha escrito en las últimas 24 horas el mensaje podría no entregarse.",
      };
    }

    return { success: true, via: useTemplate ? "template" : "text" };
  } catch (error) {
    console.error("Error enviando mensaje por WhatsApp:", error);
    const message = error instanceof Error ? error.message : "No se pudo enviar el mensaje por WhatsApp.";
    if (error instanceof MetaApiError && (error.code === 190 || error.code === 10 || error.code === 200)) {
      return { success: false, error: `${message} Vuelve a conectar WhatsApp desde la configuración.` };
    }
    return { success: false, error: message };
  }
}
