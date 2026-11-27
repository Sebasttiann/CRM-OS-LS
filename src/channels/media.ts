/**
 * Adjuntos de los mensajes (columna `messages.media`). El CRM no guarda los archivos: guarda su
 * referencia en el proveedor. Los de WhatsApp se descargan con la clave de API y Meta los borra
 * pasados unos días.
 */

export type AttachmentKind = "image" | "audio" | "video" | "file";

export type Attachment = {
  kind: AttachmentKind;
  /** Dónde descargarlo. Sin URL (Simulador, o envío sin eco todavía) solo se muestra el nombre. */
  url?: string;
  mimeType?: string;
  name?: string;
};

export type MessageMedia = {
  attachments: Attachment[];
  /** Texto de los audios, para que el equipo lo lea y el agente lo entienda. */
  transcript?: string;
};

/** Lo que se envía desde la bandeja. */
export type OutgoingFile = { name: string; mimeType: string; data: Uint8Array; voiceNote?: boolean };

/** Vercel corta las peticiones de más de 4,5 MB: se deja margen para el resto del formulario. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export const UPLOAD_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "video/mp4",
  "audio/mpeg",
  "audio/mp4",
  "audio/aac",
  "audio/ogg",
  "audio/webm",
  "audio/wav",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
];

/** `audio/webm;codecs=opus` → `audio/webm`. */
export const baseMime = (type: string | null | undefined) => (type ?? "").split(";")[0].trim().toLowerCase();

export function kindOfMime(mimeType: string): AttachmentKind {
  const type = baseMime(mimeType);
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("audio/")) return "audio";
  if (type.startsWith("video/")) return "video";
  return "file";
}

const PLACEHOLDER: Record<AttachmentKind, string> = {
  image: "[Imagen]",
  audio: "[Audio]",
  video: "[Video]",
  file: "[Archivo]",
};

/** Texto de un mensaje que solo lleva adjunto (vista previa de la bandeja e historial del agente). */
export function placeholderFor(attachments: Attachment[]): string {
  return attachments.length ? PLACEHOLDER[attachments[0].kind] : "[Adjunto]";
}

export const isPlaceholder = (body: string) => body === "[Adjunto]" || Object.values(PLACEHOLDER).includes(body);

/** Convierte los adjuntos de un aviso del proveedor (formato no confiable) a los nuestros. */
export function parseAttachments(raw: unknown): Attachment[] {
  if (!Array.isArray(raw)) return [];
  const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  return raw.slice(0, 10).flatMap((item): Attachment[] => {
    if (!item || typeof item !== "object") return [];
    const a = item as Record<string, unknown>;
    const payload = (a.payload && typeof a.payload === "object" ? a.payload : {}) as Record<string, unknown>;
    const type = text(a.type)?.toLowerCase();
    const mimeType = text(a.mimeType) ?? text(payload.mimeType) ?? text(payload.mime_type);
    const kind: AttachmentKind =
      type === "image" || type === "sticker" ? "image" : type === "audio" || type === "voice" ? "audio" : type === "video" ? "video" : "file";
    const url = text(a.url);
    return [
      {
        kind,
        url: url?.startsWith("https://") ? url : undefined,
        mimeType,
        name: text(a.filename) ?? text(a.name) ?? text(payload.filename),
      },
    ];
  });
}

/**
 * Descarga un adjunto. La clave de API SOLO viaja a Zernio: cualquier otra dirección se pide sin
 * credenciales.
 */
export async function fetchAttachment(url: string, apiKey: string | null, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const target = new URL(url);
  if (target.protocol !== "https:") throw new Error("Dirección de adjunto no válida.");
  const isZernio = target.hostname === "zernio.com";
  return fetchImpl(target, {
    headers: isZernio && apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    signal: AbortSignal.timeout(30_000),
  });
}
