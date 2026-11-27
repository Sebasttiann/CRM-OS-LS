/**
 * Transcribe los audios que el cliente mandó y que el agente todavía no ha contestado. El texto
 * queda en `messages.media.transcript`: se paga una sola vez y el equipo lo ve en la bandeja.
 */
import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { messages } from "@/db/schema";
import { getZernioConnection } from "@/channels/connection";
import { baseMime, fetchAttachment, type Attachment } from "@/channels/media";
import type { LlmClient } from "./llm";

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
/** Tope de audios por turno: una ráfaga no debe disparar el gasto. */
const MAX_PER_TURN = 5;

const EXTENSION: Record<string, string> = {
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/webm": "webm",
  "audio/wav": "wav",
  "audio/amr": "amr",
};

async function download(attachment: Attachment, apiKey: string | null) {
  const res = await fetchAttachment(attachment.url!, apiKey);
  if (!res.ok) throw new Error(`No se pudo descargar el audio (${res.status}).`);
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > MAX_AUDIO_BYTES) throw new Error("El audio es demasiado grande.");
  // WhatsApp manda sus notas de voz en ogg/opus.
  const type = baseMime(res.headers.get("content-type") ?? attachment.mimeType);
  const mime = EXTENSION[type] ? type : "audio/ogg";
  return { audio: new Blob([bytes], { type: mime }), filename: `audio.${EXTENSION[mime]}` };
}

/**
 * Devuelve el costo y los problemas (para el registro del agente). Un audio que no se puede
 * transcribir no detiene la respuesta: el agente pedirá que lo escriban.
 */
export async function transcribePendingAudios(db: Db, conversationId: string, llm: LlmClient) {
  let costCents = 0;
  const errors: string[] = [];
  const recent = await db
    .select({ id: messages.id, direction: messages.direction, media: messages.media })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(30);
  const answered = recent.findIndex((m) => m.direction === "out");
  const pending = recent
    .slice(0, answered === -1 ? recent.length : answered)
    .filter((m) => !m.media?.transcript && m.media?.attachments.some((a) => a.kind === "audio" && a.url))
    .slice(0, MAX_PER_TURN);
  if (!pending.length || !llm.transcribe) return { costCents, errors };

  const apiKey = (await getZernioConnection(db))?.apiKey ?? null;
  for (const message of pending) {
    try {
      const attachment = message.media!.attachments.find((a) => a.kind === "audio" && a.url)!;
      const result = await llm.transcribe(await download(attachment, apiKey));
      costCents += result.costCents;
      if (result.text) {
        await db.update(messages).set({ media: { ...message.media!, transcript: result.text } }).where(eq(messages.id, message.id));
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "No se pudo transcribir el audio.");
    }
  }
  return { costCents, errors };
}
