const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v21.0";
const META_GRAPH_BASE_URL = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

export const WHATSAPP_NOTIFICATION_TEMPLATE_NAME = "medisoft_notificacion_paciente";
export const WHATSAPP_NOTIFICATION_TEMPLATE_LANGUAGE = "es";

export type EmbeddedSignupPayload = {
  code?: string;
  /** URL (origin + pathname) de la página que abrió el diálogo de Meta. */
  pageUrl?: string;
  business_id?: string;
  businessAccountId?: string;
  phone_number_id?: string;
  phoneNumberId?: string;
  waba_id?: string;
  wabaId?: string;
  data?: {
    business_id?: string;
    phone_number_id?: string;
    waba_id?: string;
  };
  [key: string]: unknown;
};

type MetaErrorBody = { error?: { message?: string; code?: number; error_subcode?: number } };

export class MetaApiError extends Error {
  code?: number;
  subcode?: number;
  constructor(message: string, code?: number, subcode?: number) {
    super(message);
    this.name = "MetaApiError";
    this.code = code;
    this.subcode = subcode;
  }
}

/** 36008: "Error validating verification code... redirect_uri is identical to the one you used in the OAuth dialog". */
const REDIRECT_URI_MISMATCH_SUBCODE = 36008;
const SDK_DEFAULT_REDIRECT_URI = "https://www.facebook.com/connect/login_success.html";

export type MetaPhoneNumber = {
  id: string;
  verified_name?: string;
  display_phone_number?: string;
  quality_rating?: string;
  messaging_limit_tier?: string;
};

function getMetaAppCredentials() {
  const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;

  if (!appId || !appSecret) {
    throw new Error("Configura META_APP_ID y META_APP_SECRET para completar Embedded Signup.");
  }

  return { appId, appSecret };
}

export function getMetaSystemUserToken() {
  return process.env.META_SYSTEM_USER_ACCESS_TOKEN || null;
}

async function graphRequest<T>(
  path: string,
  {
    method = "GET",
    accessToken,
    query,
    body,
    fallbackError,
  }: {
    method?: "GET" | "POST" | "DELETE";
    accessToken?: string;
    query?: Record<string, string>;
    body?: unknown;
    fallbackError: string;
  }
): Promise<T> {
  const url = new URL(`${META_GRAPH_BASE_URL}/${path.replace(/^\//, "")}`);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);

  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let payload: (T & MetaErrorBody) | null = null;
  try {
    payload = (await response.json()) as T & MetaErrorBody;
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.error) {
    throw new MetaApiError(payload?.error?.message || fallbackError, payload?.error?.code, payload?.error?.error_subcode);
  }

  return payload as T;
}

export function normalizeEmbeddedSignupPayload(payload: EmbeddedSignupPayload) {
  const pick = (...values: unknown[]) => {
    const value = values.find((item) => typeof item === "string" || typeof item === "number");
    return value === undefined ? null : String(value).trim() || null;
  };

  return {
    businessAccountId: pick(payload.businessAccountId, payload.business_id, payload.data?.business_id),
    phoneNumberId: pick(payload.phoneNumberId, payload.phone_number_id, payload.data?.phone_number_id),
    wabaId: pick(payload.wabaId, payload.waba_id, payload.data?.waba_id),
  };
}

/**
 * Intercambia el code de Embedded Signup por el token de integración de negocio del cliente.
 * Meta exige que el redirect_uri coincida con el usado por el diálogo OAuth; con el SDK de JS ese valor
 * no se expone, así que se prueba sin redirect_uri, con la URL de la página que abrió el diálogo
 * y con la URL por defecto del SDK. Solo se reintenta ante errores de redirect_uri (36008 / 191).
 */
export async function exchangeEmbeddedSignupCode(code: string, pageUrl?: string | null) {
  const { appId, appSecret } = getMetaAppCredentials();
  const candidates: Array<string | null> = [null];
  if (pageUrl) {
    const origin = new URL(pageUrl).origin;
    candidates.push(pageUrl, pageUrl.endsWith("/") ? pageUrl.slice(0, -1) : `${pageUrl}/`, origin, `${origin}/`);
  }
  candidates.push(SDK_DEFAULT_REDIRECT_URI);
  console.info("Embedded Signup: intercambiando code", { pageUrl: pageUrl ?? "(sin pageUrl)" });

  const attempts: string[] = [];
  for (const redirectUri of [...new Set(candidates)]) {
    const query: Record<string, string> = { client_id: appId, client_secret: appSecret, code };
    if (redirectUri !== null) query.redirect_uri = redirectUri;

    try {
      const body = await graphRequest<{ access_token?: string }>("oauth/access_token", {
        query,
        fallbackError: "No se pudo intercambiar el código de Meta.",
      });
      if (!body.access_token) throw new Error("Meta no devolvió un token de acceso.");
      console.info("Embedded Signup: code intercambiado", { redirectUri: redirectUri ?? "(sin redirect_uri)" });
      return body.access_token;
    } catch (error) {
      if (!isRetryableRedirectError(error)) throw error;
      const label = redirectUri ?? "(sin redirect_uri)";
      attempts.push(`${label}: ${(error as Error).message}`);
      console.warn("Embedded Signup: redirect_uri rechazado, probando siguiente opción", {
        redirectUri: label,
        code: (error as MetaApiError).code,
        subcode: (error as MetaApiError).subcode,
        message: (error as Error).message,
      });
    }
  }

  throw new Error(
    `Meta rechazó el código de autorización. Revisa "App Domains" y "Valid OAuth Redirect URIs" en la app de Meta. Intentos: ${attempts.join(" | ")}`
  );
}

/**
 * 36008: redirect_uri distinto al del diálogo. 191: el dominio del redirect_uri no está en App Domains.
 * En ambos casos se puede probar con otro redirect_uri (el code no se consume si el intercambio falla).
 */
function isRetryableRedirectError(error: unknown) {
  return (
    error instanceof MetaApiError &&
    (error.subcode === REDIRECT_URI_MISMATCH_SUBCODE || error.code === 191 || /Can't load URL/i.test(error.message))
  );
}

/** Devuelve los WABA IDs a los que el token del cliente tiene acceso (granular scopes). */
export async function fetchGrantedWabaIds(accessToken: string) {
  const { appId, appSecret } = getMetaAppCredentials();
  const body = await graphRequest<{
    data?: { granular_scopes?: Array<{ scope?: string; target_ids?: string[] }> };
  }>("debug_token", {
    query: { input_token: accessToken, access_token: `${appId}|${appSecret}` },
    fallbackError: "No se pudo validar el token de Meta.",
  });

  const ids = new Set<string>();
  for (const scope of body.data?.granular_scopes ?? []) {
    if (scope.scope === "whatsapp_business_management" || scope.scope === "whatsapp_business_messaging") {
      for (const id of scope.target_ids ?? []) ids.add(String(id));
    }
  }
  return [...ids];
}

export async function fetchWabaPhoneNumbers(wabaId: string, accessToken: string) {
  const body = await graphRequest<{ data?: MetaPhoneNumber[] }>(`${wabaId}/phone_numbers`, {
    accessToken,
    query: { fields: "id,verified_name,display_phone_number,quality_rating,messaging_limit_tier" },
    fallbackError: "No se pudieron consultar los números de la cuenta de WhatsApp.",
  });
  return body.data ?? [];
}

export async function fetchMetaPhoneNumber(phoneNumberId: string, accessToken: string) {
  return graphRequest<MetaPhoneNumber>(phoneNumberId, {
    accessToken,
    query: { fields: "id,verified_name,display_phone_number,quality_rating,messaging_limit_tier" },
    fallbackError: "No se pudo consultar el número de WhatsApp en Meta.",
  });
}

/** Suscribe nuestra app a los webhooks de la WABA del cliente. */
export async function subscribeAppToWaba(wabaId: string, accessToken: string) {
  return graphRequest<{ success?: boolean }>(`${wabaId}/subscribed_apps`, {
    method: "POST",
    accessToken,
    fallbackError: "No se pudo suscribir la app a los webhooks de la cuenta de WhatsApp.",
  });
}

export async function unsubscribeAppFromWaba(wabaId: string, accessToken: string) {
  return graphRequest<{ success?: boolean }>(`${wabaId}/subscribed_apps`, {
    method: "DELETE",
    accessToken,
    fallbackError: "No se pudo quitar la suscripción de la app.",
  });
}

/** Registra el número en Cloud API (obligatorio para poder enviar mensajes). */
export async function registerPhoneNumber(phoneNumberId: string, pin: string, accessToken: string) {
  return graphRequest<{ success?: boolean }>(`${phoneNumberId}/register`, {
    method: "POST",
    accessToken,
    body: { messaging_product: "whatsapp", pin },
    fallbackError: "No se pudo registrar el número en WhatsApp Cloud API.",
  });
}

export async function fetchTemplateStatus(wabaId: string, name: string, language: string, accessToken: string) {
  const body = await graphRequest<{ data?: Array<{ name?: string; status?: string; language?: string }> }>(
    `${wabaId}/message_templates`,
    {
      accessToken,
      query: { name, fields: "name,status,language" },
      fallbackError: "No se pudo consultar la plantilla de WhatsApp.",
    }
  );
  return body.data?.find((template) => template.name === name && template.language === language)?.status ?? null;
}

/**
 * Crea (si no existe) la plantilla de utilidad usada para notificaciones iniciadas por la clínica.
 * Meta solo permite mensajes de texto libre dentro de las 24h posteriores al último mensaje del paciente;
 * fuera de esa ventana hay que usar una plantilla aprobada.
 */
export async function ensureNotificationTemplate(wabaId: string, accessToken: string) {
  const name = WHATSAPP_NOTIFICATION_TEMPLATE_NAME;
  const language = WHATSAPP_NOTIFICATION_TEMPLATE_LANGUAGE;

  const existing = await fetchTemplateStatus(wabaId, name, language, accessToken);
  if (existing) return { name, language, status: existing };

  const created = await graphRequest<{ status?: string }>(`${wabaId}/message_templates`, {
    method: "POST",
    accessToken,
    body: {
      name,
      language,
      category: "UTILITY",
      components: [
        {
          type: "BODY",
          text: "Hola {{1}}, te escribimos de {{2}} con la siguiente información: {{3}}. Si tienes alguna consulta, responde a este mensaje.",
          example: {
            body_text: [["Ana López", "Clínica Dental Sonrisas", "Tu cita es el lunes 5 de enero a las 10:00 a. m. con la Dra. Pérez"]],
          },
        },
      ],
    },
    fallbackError: "No se pudo crear la plantilla de notificaciones en WhatsApp.",
  });

  return { name, language, status: created.status || "PENDING" };
}

export function normalizeWhatsappRecipientPhone(phone: string) {
  const trimmed = phone.trim();
  if (!trimmed) return "";
  return trimmed.replace(/\D/g, "");
}

type MetaSendMessageResponse = { messages?: Array<{ id?: string }> };

export async function sendWhatsappTextMessage({
  phoneNumberId,
  to,
  body,
  accessToken,
}: {
  phoneNumberId: string;
  to: string;
  body: string;
  accessToken: string;
}) {
  const recipient = normalizeWhatsappRecipientPhone(to);
  if (!recipient) throw new Error("El número de destino es requerido para enviar WhatsApp.");

  return graphRequest<MetaSendMessageResponse>(`${phoneNumberId}/messages`, {
    method: "POST",
    accessToken,
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipient,
      type: "text",
      text: { preview_url: false, body },
    },
    fallbackError: "No se pudo enviar el mensaje por WhatsApp.",
  });
}

/** Meta no acepta saltos de línea, tabulaciones ni más de 4 espacios seguidos en parámetros de plantilla. */
export function sanitizeTemplateParameter(value: string, maxLength = 700) {
  const clean = value
    .replace(/[\r\n\t]+/g, " | ")
    .replace(/ {2,}/g, " ")
    .replace(/(\s*\|\s*)+/g, " | ")
    .replace(/^\s*\|\s*|\s*\|\s*$/g, "")
    .trim();
  return clean.length > maxLength ? `${clean.slice(0, maxLength - 1)}…` : clean || "-";
}

export async function sendWhatsappTemplateMessage({
  phoneNumberId,
  to,
  templateName,
  language,
  parameters,
  accessToken,
}: {
  phoneNumberId: string;
  to: string;
  templateName: string;
  language: string;
  parameters: string[];
  accessToken: string;
}) {
  const recipient = normalizeWhatsappRecipientPhone(to);
  if (!recipient) throw new Error("El número de destino es requerido para enviar WhatsApp.");

  return graphRequest<MetaSendMessageResponse>(`${phoneNumberId}/messages`, {
    method: "POST",
    accessToken,
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipient,
      type: "template",
      template: {
        name: templateName,
        language: { code: language },
        components: [
          {
            type: "body",
            parameters: parameters.map((text) => ({ type: "text", text: sanitizeTemplateParameter(text) })),
          },
        ],
      },
    },
    fallbackError: "No se pudo enviar la plantilla por WhatsApp.",
  });
}
