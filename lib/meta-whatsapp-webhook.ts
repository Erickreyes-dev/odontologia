import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type MetaStatus = {
  id?: string;
  status?: string;
  timestamp?: string;
  recipient_id?: string;
  errors?: Array<{ code?: number; title?: string; message?: string; error_data?: { details?: string } }>;
};

type MetaInboundMessage = { id?: string; from?: string; timestamp?: string; type?: string };

type MetaWebhookChangeValue = {
  metadata?: { phone_number_id?: string; display_phone_number?: string };
  statuses?: MetaStatus[];
  messages?: MetaInboundMessage[];
  event?: string;
  message_template_name?: string;
  message_template_language?: string;
  [key: string]: unknown;
};

type MetaWebhookPayload = {
  object?: string;
  entry?: Array<{ id?: string; changes?: Array<{ field?: string; value?: MetaWebhookChangeValue }> }>;
};

function getVerifyToken() {
  return (process.env.META_WEBHOOK_VERIFY_TOKEN || process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || "").trim();
}

function verifySignature(rawBody: string, signatureHeader: string | null) {
  const appSecret = process.env.META_APP_SECRET || "";
  // Fail-closed: sin app secret no podemos comprobar que el evento venga de Meta.
  if (!appSecret) return false;
  if (!signatureHeader?.startsWith("sha256=")) return false;

  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  const received = Buffer.from(signatureHeader.slice("sha256=".length), "hex");

  return expected.length === received.length && timingSafeEqual(expected, received);
}

const STATUS_RANK: Record<string, number> = { accepted: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

async function handleStatus(connection: { id: string; tenantId: string }, status: MetaStatus) {
  if (!status.id || !status.status) return;
  const error = status.errors?.[0];
  const errorData = {
    errorCode: error?.code != null ? String(error.code) : null,
    errorMessage: error ? [error.title, error.message, error.error_data?.details].filter(Boolean).join(" - ") : null,
  };

  const existing = await prisma.whatsappMessage.findUnique({
    where: { metaMessageId: status.id },
    select: { status: true },
  });

  if (!existing) {
    await prisma.whatsappMessage.create({
      data: {
        tenantId: connection.tenantId,
        connectionId: connection.id,
        direction: "outbound",
        metaMessageId: status.id,
        phone: status.recipient_id ?? "",
        messageType: "unknown",
        status: status.status,
        ...errorData,
      },
    });
    return;
  }

  // Los webhooks pueden llegar desordenados: no retroceder de "read" a "delivered".
  if ((STATUS_RANK[status.status] ?? 0) < (STATUS_RANK[existing.status] ?? 0)) return;

  await prisma.whatsappMessage.update({
    where: { metaMessageId: status.id },
    data: { status: status.status, ...errorData },
  });

  if (status.status === "failed") {
    console.warn("WhatsApp: mensaje fallido", { tenantId: connection.tenantId, metaMessageId: status.id, ...errorData });
  }
}

async function handleInboundMessage(connection: { id: string; tenantId: string }, message: MetaInboundMessage) {
  if (!message.id || !message.from) return;
  await prisma.whatsappMessage.upsert({
    where: { metaMessageId: message.id },
    create: {
      tenantId: connection.tenantId,
      connectionId: connection.id,
      direction: "inbound",
      metaMessageId: message.id,
      phone: message.from,
      messageType: message.type ?? "unknown",
      status: "received",
    },
    update: {},
  });
}

async function processWebhookPayload(payload: MetaWebhookPayload) {
  if (payload.object !== "whatsapp_business_account") return;

  for (const entry of payload.entry ?? []) {
    const wabaId = entry.id;

    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};

      if (change.field === "message_template_status_update" && wabaId && value.message_template_name) {
        await prisma.whatsappConnection.updateMany({
          where: {
            wabaId,
            templateName: value.message_template_name,
            ...(value.message_template_language ? { templateLanguage: value.message_template_language } : {}),
          },
          data: { templateStatus: value.event ?? null },
        });
        continue;
      }

      if (change.field !== "messages") continue;

      const phoneNumberId = value.metadata?.phone_number_id;
      if (!phoneNumberId) continue;

      const connection = await prisma.whatsappConnection.findFirst({
        where: { phoneNumberId, status: "connected" },
        orderBy: { updateAt: "desc" },
        select: { id: true, tenantId: true },
      });
      if (!connection) {
        console.warn("WhatsApp webhook para un número sin conexión activa", { phoneNumberId });
        continue;
      }

      for (const status of value.statuses ?? []) await handleStatus(connection, status);
      for (const message of value.messages ?? []) await handleInboundMessage(connection, message);
    }
  }
}

export async function verifyMetaWhatsappWebhook(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token")?.trim();
  const challenge = searchParams.get("hub.challenge");
  const verifyToken = getVerifyToken();

  if (verifyToken && mode === "subscribe" && token && token === verifyToken && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return NextResponse.json({ error: "Webhook de Meta no verificado." }, { status: 403 });
}

export async function receiveMetaWhatsappWebhook(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  if (!verifySignature(rawBody, signature)) {
    return NextResponse.json({ error: "Firma inválida de Meta." }, { status: 401 });
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Payload inválido." }, { status: 400 });
  }

  try {
    await processWebhookPayload(payload);
  } catch (error) {
    // Se responde 200 igualmente para que Meta no reintente en bucle; el error queda en logs.
    console.error("Error procesando webhook de WhatsApp:", error);
  }

  return NextResponse.json({ received: true });
}
