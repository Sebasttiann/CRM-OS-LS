/**
 * Webhook de Zernio. Regla 7: un mismo evento del proveedor se procesa UNA sola vez
 * (webhook_events único por proveedor + id). Si el procesamiento falla, el evento queda sin
 * `processed_at` y se vuelve a procesar cuando Zernio reintente.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { conversations, messages, webhookEvents, type Channel } from "@/db/schema";
import { receiveInbound } from "@/crm/messaging";
import { getZernioConnection } from "./connection";
import { parseAttachments, placeholderFor } from "./media";
import { verifyZernioSignature } from "./zernio";

type Payload = {
  id?: unknown;
  event?: unknown;
  timestamp?: string;
  account?: { accountId?: string; id?: string; platform?: string };
  conversation?: { id?: string; participantName?: string };
  message?: {
    id?: string;
    /** Id del mensaje en WhatsApp: el que devuelve Zernio al enviar. `id` es su id interno. */
    platformMessageId?: string;
    text?: string | null;
    attachments?: unknown;
    sentAt?: string;
    source?: string;
    sender?: { id?: string; name?: string; phone?: string; phoneNumber?: string };
  };
  metadata?: { standby?: boolean };
  source?: string;
};

export type WebhookResult = {
  status: number;
  body: Record<string, unknown>;
  /** Conversación a la que el agente debe responder (la ruta lo agenda con `after`). */
  replyTo?: string;
};

const CHANNEL: Record<string, Channel> = { whatsapp: "whatsapp", instagram: "instagram", facebook: "messenger", messenger: "messenger" };

function phoneOf(sender: NonNullable<Payload["message"]>["sender"], platform: string): string | null {
  const raw = sender?.phoneNumber ?? sender?.phone ?? (platform === "whatsapp" ? sender?.id : undefined);
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : null;
}

export async function handleZernioWebhook(
  db: Db,
  input: { rawBody: string; signature: string | null; now?: Date },
): Promise<WebhookResult> {
  const conn = await getZernioConnection(db);
  const secret = conn?.webhookSecret;
  if (!secret) return { status: 503, body: { error: "WhatsApp no está configurado en el CRM." } };
  if (!verifyZernioSignature(input.rawBody, input.signature, secret)) return { status: 401, body: { error: "Firma no válida" } };

  let p: Payload;
  try {
    p = JSON.parse(input.rawBody) as Payload;
  } catch {
    return { status: 400, body: { error: "JSON no válido" } };
  }
  if (typeof p.id !== "string" || !p.id || typeof p.event !== "string") {
    return { status: 400, body: { error: "Faltan id o event" } };
  }

  // Registro idempotente del evento.
  await db
    .insert(webhookEvents)
    .values({ provider: "zernio", externalId: p.id, payload: p as Record<string, unknown> })
    .onConflictDoNothing({ target: [webhookEvents.provider, webhookEvents.externalId] });
  const [event] = await db
    .select()
    .from(webhookEvents)
    .where(and(eq(webhookEvents.provider, "zernio"), eq(webhookEvents.externalId, p.id)));
  if (event.processedAt) return { status: 200, body: { received: true, duplicate: true } };

  const done = (error: string | null = null) =>
    db.update(webhookEvents).set({ processedAt: input.now ?? new Date(), error }).where(eq(webhookEvents.id, event.id));

  try {
    const account = p.account?.accountId ?? p.account?.id;
    const accounts: [Channel, string | undefined | null][] = [
      ["whatsapp", conn?.accountId],
      ["instagram", conn?.settings.instagramAccountId],
      ["messenger", conn?.settings.messengerAccountId],
    ];
    const accountChannel = account ? accounts.find(([, id]) => id === account)?.[0] : undefined;
    if (conn?.accountId && account && !accountChannel) {
      await done("Evento de otra cuenta de Zernio: ignorado");
      return { status: 200, body: { received: true, ignored: "other_account" } };
    }
    const convId = p.conversation?.id;
    const platform = (p.account?.platform ?? "whatsapp").toLowerCase();

    if (p.event === "message.received" && convId) {
      const attachments = parseAttachments(p.message?.attachments);
      const text = p.message?.text?.trim() || placeholderFor(attachments);
      const result = await receiveInbound(db, {
        provider: "zernio",
        channel: accountChannel ?? CHANNEL[platform] ?? "whatsapp",
        externalConversationId: convId,
        externalMessageId: p.message?.id ?? p.id,
        body: text,
        media: attachments.length ? { attachments } : undefined,
        contact: {
          phone: phoneOf(p.message?.sender, platform),
          name: p.conversation?.participantName ?? p.message?.sender?.name ?? null,
        },
        receivedAt: p.message?.sentAt ? new Date(p.message.sentAt) : (input.now ?? new Date()),
      });
      await done();
      return {
        status: 200,
        body: { received: true },
        replyTo: result.duplicate || p.metadata?.standby ? undefined : result.conversation.id,
      };
    }

    if (p.event === "message.sent" && convId && p.message?.id) {
      // Mensaje enviado fuera del CRM (panel de Zernio o app de WhatsApp Business).
      const [conv] = await db
        .select()
        .from(conversations)
        .where(and(eq(conversations.provider, "zernio"), eq(conversations.externalId, convId)));
      if (conv) {
        const attachments = parseAttachments(p.message.attachments);
        const externalId = p.message.platformMessageId ?? p.message.id;
        const inserted = await db
          .insert(messages)
          .values({
            conversationId: conv.id,
            direction: "out",
            sender: "staff",
            body: p.message.text?.trim() || placeholderFor(attachments),
            media: attachments.length ? { attachments } : undefined,
            externalId,
            status: "sent",
            createdAt: p.message.sentAt ? new Date(p.message.sentAt) : (input.now ?? new Date()),
          })
          .onConflictDoNothing({ target: [messages.conversationId, messages.externalId] })
          .returning({ id: messages.id });
        // El mensaje lo envió el CRM: el aviso aporta la URL con la que reproducirlo.
        if (!inserted.length && attachments.some((a) => a.url)) {
          const [own] = await db
            .select({ id: messages.id, media: messages.media })
            .from(messages)
            .where(and(eq(messages.conversationId, conv.id), eq(messages.externalId, externalId)));
          if (own && !own.media?.attachments.some((a) => a.url)) {
            const merged = attachments.map((a, i) => ({ ...a, name: own.media?.attachments[i]?.name ?? a.name }));
            await db.update(messages).set({ media: { ...own.media, attachments: merged } }).where(eq(messages.id, own.id));
          }
        }
        // Si una persona respondió desde la app de WhatsApp Business, el agente se pausa.
        if (inserted.length && (p.message.source ?? p.source) === "whatsapp_business_app") {
          await db
            .update(conversations)
            .set({ agentState: "paused", handoffReason: "Respondieron desde la app de WhatsApp Business" })
            .where(eq(conversations.id, conv.id));
        }
      }
      await done();
      return { status: 200, body: { received: true } };
    }

    if ((p.event === "message.delivered" || p.event === "message.read" || p.event === "message.failed") && p.message?.id) {
      const status = p.event === "message.delivered" ? "delivered" : p.event === "message.read" ? "read" : "failed";
      const ids = [p.message.platformMessageId, p.message.id].filter((id): id is string => Boolean(id));
      await db.update(messages).set({ status }).where(inArray(messages.externalId, ids));
      await done();
      return { status: 200, body: { received: true } };
    }

    await done();
    return { status: 200, body: { received: true, ignored: p.event } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error";
    await db.update(webhookEvents).set({ error: message.slice(0, 500) }).where(eq(webhookEvents.id, event.id));
    return { status: 500, body: { error: "No se pudo procesar; Zernio reintentará." } };
  }
}
