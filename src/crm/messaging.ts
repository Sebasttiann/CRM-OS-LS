/**
 * Mensajes entrantes y salientes. `receiveInbound` es la ÚNICA puerta de entrada de mensajes:
 * la usan el Simulador y los webhooks de los canales.
 *
 * Invariante: un mensaje del proveedor se guarda una sola vez, aunque el webhook llegue
 * repetido (restricción única conversación + external_id).
 */
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  contacts,
  conversations,
  messages,
  type Channel,
  type ContactSource,
  type ConversationProvider,
} from "@/db/schema";
import { canSendFreeText, getAdapter } from "@/channels";
import { fillTemplate } from "@/channels/templates";
import {
  kindOfMime,
  MAX_UPLOAD_BYTES,
  placeholderFor,
  UPLOAD_TYPES,
  type Attachment,
  type MessageMedia,
  type OutgoingFile,
} from "@/channels/media";
import { normalizePhone } from "@/lib/phone";
import { firstStageId } from "./contacts";

export type InboundInput = {
  provider: ConversationProvider;
  channel: Channel;
  /** Id de la conversación en el proveedor (en el Simulador: `sim-<contactId>`). */
  externalConversationId: string;
  /** Id del mensaje en el proveedor: es lo que evita duplicados. */
  externalMessageId: string;
  body: string;
  media?: MessageMedia;
  contact: { id?: string; phone?: string | null; name?: string | null };
  receivedAt?: Date;
};

const SOURCE_BY_CHANNEL: Record<Channel, ContactSource> = {
  whatsapp: "whatsapp",
  instagram: "whatsapp",
  messenger: "whatsapp",
  web: "web_form",
  simulator: "simulator",
};

export class MessagingError extends Error {}

export async function receiveInbound(db: Db, input: InboundInput) {
  const body = input.body.trim();
  if (!body) throw new MessagingError("Mensaje vacío.");
  const at = input.receivedAt ?? new Date();

  return db.transaction(async (tx) => {
    // 1. Contacto: por id, por teléfono o nuevo.
    let contactId = input.contact.id;
    if (!contactId) {
      const [known] = await tx
        .select({ contactId: conversations.contactId })
        .from(conversations)
        .where(and(eq(conversations.provider, input.provider), eq(conversations.externalId, input.externalConversationId)));
      // Sin teléfono no hay otra forma de reconocer a la persona: evita crear un contacto por mensaje.
      if (known && !normalizePhone(input.contact.phone)) {
        contactId = known.contactId;
        const name = input.contact.name?.trim();
        if (name) await tx.update(contacts).set({ fullName: sql`coalesce(${contacts.fullName}, ${name})` }).where(eq(contacts.id, contactId));
      }
    }
    if (!contactId) {
      const phone = normalizePhone(input.contact.phone);
      const name = input.contact.name?.trim() || null;
      const stageId = await firstStageId(tx as unknown as Db);
      if (phone) {
        const [row] = await tx
          .insert(contacts)
          .values({ phone, fullName: name, source: SOURCE_BY_CHANNEL[input.channel], stageId })
          .onConflictDoUpdate({
            target: contacts.phone,
            // No pisa el nombre que puso el personal; solo completa si estaba vacío.
            set: { fullName: sql`coalesce(${contacts.fullName}, excluded.full_name)` },
          })
          .returning({ id: contacts.id });
        contactId = row.id;
      } else {
        const [row] = await tx
          .insert(contacts)
          .values({ fullName: name, source: SOURCE_BY_CHANNEL[input.channel], stageId })
          .returning({ id: contacts.id });
        contactId = row.id;
      }
    }

    // 2. Conversación (única por proveedor + id externo).
    await tx
      .insert(conversations)
      .values({
        contactId,
        channel: input.channel,
        provider: input.provider,
        externalId: input.externalConversationId,
      })
      .onConflictDoNothing({ target: [conversations.provider, conversations.externalId] });
    const [conversation] = await tx
      .select()
      .from(conversations)
      .where(and(eq(conversations.provider, input.provider), eq(conversations.externalId, input.externalConversationId)));

    // 3. Mensaje (una sola vez).
    const [message] = await tx
      .insert(messages)
      .values({
        conversationId: conversation.id,
        direction: "in",
        sender: "contact",
        body,
        media: input.media,
        externalId: input.externalMessageId,
        status: "delivered",
        createdAt: at,
      })
      .onConflictDoNothing({ target: [messages.conversationId, messages.externalId] })
      .returning();

    if (!message) {
      const [existing] = await tx
        .select()
        .from(messages)
        .where(and(eq(messages.conversationId, conversation.id), eq(messages.externalId, input.externalMessageId)));
      return { duplicate: true as const, conversation, message: existing, contactId };
    }

    // 4. Ventana de 24 h, orden de la bandeja y no leídos.
    const [updated] = await tx
      .update(conversations)
      .set({
        lastInboundAt: at,
        lastMessageAt: at,
        unreadCount: sql`${conversations.unreadCount} + 1`,
        status: "open",
      })
      .where(eq(conversations.id, conversation.id))
      .returning();
    await tx.update(contacts).set({ updatedAt: at }).where(eq(contacts.id, contactId));

    return { duplicate: false as const, conversation: updated, message, contactId };
  });
}

/**
 * Guarda un mensaje que envió el CRM. El aviso `message.sent` del proveedor puede llegar antes y
 * haberlo guardado ya como si fuera del equipo: en ese caso se corrige esa fila en vez de fallar.
 * El estado no se pisa, porque el proveedor puede haberlo avanzado (entregado, leído).
 */
export async function saveOutbound(db: Db, values: typeof messages.$inferInsert) {
  const [message] = await db
    .insert(messages)
    .values(values)
    .onConflictDoUpdate({
      target: [messages.conversationId, messages.externalId],
      set: {
        sender: values.sender,
        senderStaffId: values.senderStaffId ?? null,
        body: values.body,
        // Si el aviso ya trajo la URL del adjunto y el envío no, se conserva.
        ...(values.media?.attachments.some((a) => a.url) ? { media: values.media } : {}),
      },
    })
    .returning();
  return message;
}

/** Respuesta escrita por una persona del equipo desde la bandeja. */
export async function sendStaffReply(db: Db, input: { conversationId: string; staffId: string; body: string; file?: OutgoingFile }) {
  const text = input.body.trim();
  const file = input.file;
  if (!text && !file) throw new MessagingError("Escribe un mensaje o adjunta un archivo.");
  if (file) {
    if (!file.data.byteLength) throw new MessagingError("El archivo está vacío.");
    if (file.data.byteLength > MAX_UPLOAD_BYTES) throw new MessagingError("El archivo supera el máximo de 4 MB.");
    if (!UPLOAD_TYPES.includes(file.mimeType)) throw new MessagingError("Ese tipo de archivo no se puede enviar. Usa imagen, PDF, Word, Excel, texto, audio o video MP4.");
  }
  // WhatsApp no admite texto junto a un audio.
  if (file && text && kindOfMime(file.mimeType) === "audio") throw new MessagingError("Un audio no puede llevar texto: envíalos por separado.");
  const attachment: Attachment | undefined = file ? { kind: kindOfMime(file.mimeType), mimeType: file.mimeType, name: file.name } : undefined;
  const body = text || placeholderFor(attachment ? [attachment] : []);
  if (body.length > 4000) throw new MessagingError("El mensaje es demasiado largo (máximo 4000 caracteres).");

  const [conversation] = await db.select().from(conversations).where(eq(conversations.id, input.conversationId));
  if (!conversation) throw new MessagingError("La conversación no existe.");
  const [contact] = await db.select({ phone: contacts.phone }).from(contacts).where(eq(contacts.id, conversation.contactId));

  const adapter = await getAdapter(db, conversation.provider, conversation.channel);
  if (!canSendFreeText(conversation.provider, conversation.lastInboundAt)) {
    throw new MessagingError(
      conversation.channel === "whatsapp"
        ? "Pasaron más de 24 h desde el último mensaje del cliente: WhatsApp solo permite plantillas aprobadas."
        : "Pasaron más de 24 h desde el último mensaje del cliente: solo podrás responder cuando vuelva a escribir.",
    );
  }
  const target = { externalConversationId: conversation.externalId, to: contact?.phone ?? null };
  const sent = file ? await adapter.sendMedia({ ...target, file, text: text || undefined }) : await adapter.sendText({ ...target, text });
  const media: MessageMedia | undefined = attachment
    ? { attachments: [{ ...attachment, url: sent.attachments?.[0]?.url }] }
    : undefined;

  const now = new Date();
  const message = await saveOutbound(db, {
    conversationId: conversation.id,
    direction: "out",
    sender: "staff",
    senderStaffId: input.staffId,
    body,
    media,
    externalId: sent.externalId ?? null,
    status: sent.status,
    createdAt: now,
  });
  await db
    .update(conversations)
    .set({ lastMessageAt: now, unreadCount: 0 })
    .where(eq(conversations.id, conversation.id));
  return message;
}

/** Plantillas aprobadas que se pueden usar en una conversación de WhatsApp. */
export async function listConversationTemplates(db: Db, conversationId: string) {
  const [conversation] = await db.select().from(conversations).where(eq(conversations.id, conversationId));
  if (!conversation) throw new MessagingError("La conversación no existe.");
  const adapter = await getAdapter(db, conversation.provider, conversation.channel);
  if (conversation.channel !== "whatsapp" || !adapter.listTemplates) {
    throw new MessagingError("Las plantillas solo existen en conversaciones de WhatsApp.");
  }
  return { conversation, adapter, templates: await adapter.listTemplates() };
}

/**
 * Envía una plantilla aprobada desde la bandeja (permitido con la ventana cerrada). El texto se
 * arma con la plantilla que informa el proveedor, no con lo que mande el navegador.
 */
export async function sendStaffTemplate(
  db: Db,
  input: { conversationId: string; staffId: string; name: string; language: string; values: Record<string, string> },
) {
  const { conversation, adapter, templates } = await listConversationTemplates(db, input.conversationId);
  const template = templates.find((t) => t.name === input.name && t.language === input.language);
  if (!template) throw new MessagingError("Esa plantilla ya no está aprobada o no existe.");
  if (template.unsupported) throw new MessagingError(`Esa plantilla no se puede enviar desde el CRM: ${template.unsupported}`);
  const params = template.variables.map((v) => (input.values[v] ?? "").trim());
  if (params.some((p) => !p)) throw new MessagingError("Completa todas las variables de la plantilla.");
  // Meta rechaza saltos de línea y tabulaciones dentro de una variable.
  if (params.some((p) => p.length > 500 || /[\n\t]/.test(p))) {
    throw new MessagingError("Cada variable debe ir en una sola línea y tener menos de 500 caracteres.");
  }

  const sent = await adapter.sendTemplate!({
    externalConversationId: conversation.externalId,
    template: {
      name: template.name,
      language: template.language,
      params,
      ...(template.variables.some((v) => !/^\d+$/.test(v)) ? { paramNames: template.variables } : {}),
    },
  });
  const values = Object.fromEntries(template.variables.map((v, i) => [v, params[i]]));
  const now = new Date();
  const message = await saveOutbound(db, {
    conversationId: conversation.id,
    direction: "out",
    sender: "staff",
    senderStaffId: input.staffId,
    body: [template.header, fillTemplate(template.body, values), template.footer].filter(Boolean).join("\n"),
    externalId: sent.externalId ?? null,
    status: sent.status,
    createdAt: now,
  });
  await db.update(conversations).set({ lastMessageAt: now, unreadCount: 0 }).where(eq(conversations.id, conversation.id));
  return message;
}

export async function markRead(db: Db, conversationId: string) {
  await db.update(conversations).set({ unreadCount: 0 }).where(eq(conversations.id, conversationId));
}

/** Simulador: la conversación simulada de un contacto (se crea al primer mensaje). */
export function simulatorConversationId(contactId: string) {
  return `sim-${contactId}`;
}
