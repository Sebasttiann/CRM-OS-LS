/**
 * Adaptadores de canal: todos tienen la misma interfaz. Ver docs/ESPECIFICACION.md, punto 7.
 * Simulador · Zernio (WhatsApp, Instagram, Messenger).
 */
import type { Db } from "@/db/client";
import type { Channel, ConversationProvider, MESSAGE_STATUSES } from "@/db/schema";
import { CHANNEL_LABEL } from "./labels";
import type { Attachment, OutgoingFile } from "./media";
import type { TemplateInfo } from "./templates";

export type SendResult = { externalId?: string; status: (typeof MESSAGE_STATUSES)[number]; attachments?: Attachment[] };

export type TemplateMessage = {
  name: string;
  language: string;
  params: string[];
  /** Solo en plantillas con variables con nombre, en el mismo orden que `params`. */
  paramNames?: string[];
};

export interface ChannelAdapter {
  provider: ConversationProvider;
  sendText(args: { externalConversationId: string | null; to: string | null; text: string }): Promise<SendResult>;
  /** Archivo o nota de voz, con texto opcional. */
  sendMedia(args: { externalConversationId: string | null; to: string | null; file: OutgoingFile; text?: string }): Promise<SendResult>;
  /** Plantilla aprobada por WhatsApp (la única forma de escribir fuera de la ventana de 24 h). */
  sendTemplate?(args: { externalConversationId: string | null; template: TemplateMessage }): Promise<SendResult>;
  /** Plantillas aprobadas de la cuenta. */
  listTemplates?(): Promise<TemplateInfo[]>;
}

export class ChannelError extends Error {}

/** El Simulador no envía nada fuera: el mensaje queda en la base y se ve en el chat simulado. */
const simulator: ChannelAdapter = {
  provider: "simulator",
  async sendText() {
    return { status: "delivered" };
  },
  async sendMedia() {
    return { status: "delivered" };
  },
  async sendTemplate() {
    return { status: "delivered" };
  },
};

const WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Ventana de 24 h de WhatsApp: solo se puede enviar texto libre si el cliente escribió en las
 * últimas 24 h. Fuera de ella, solo plantillas aprobadas. El Simulador no tiene ventana.
 */
export function canSendFreeText(provider: ConversationProvider, lastInboundAt: Date | null, now = new Date()): boolean {
  if (provider === "simulator") return true;
  if (!lastInboundAt) return false;
  return now.getTime() - lastInboundAt.getTime() < WINDOW_MS;
}

export async function getAdapter(db: Db, provider: ConversationProvider, channel: Channel = "whatsapp"): Promise<ChannelAdapter> {
  if (provider === "simulator") return simulator;
  if (provider === "zernio") {
    // Import diferido: evita dependencias circulares y no carga Zernio si no se usa.
    const { accountForChannel, getZernioConnection } = await import("./connection");
    const { createZernioAdapter } = await import("./zernio");
    const conn = await getZernioConnection(db);
    const accountId = conn ? accountForChannel(conn, channel) : null;
    if (!conn || conn.status !== "active" || !conn.apiKey || !accountId) {
      throw new ChannelError(`${CHANNEL_LABEL[channel]} no está conectado. Conéctalo en Ajustes → WhatsApp.`);
    }
    return createZernioAdapter({ apiKey: conn.apiKey, accountId });
  }
  throw new ChannelError("Este canal no está disponible.");
}
