/**
 * Sirve un adjunto de la bandeja. Hace falta porque los de WhatsApp se descargan con la clave de
 * API, que nunca llega al navegador. Solo para personal con sesión.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { messages } from "@/db/schema";
import { getZernioConnection } from "@/channels/connection";
import { baseMime, fetchAttachment } from "@/channels/media";
import { getCurrentStaff } from "@/lib/session";

// Los archivos vienen de clientes: solo estos tipos se abren en el navegador, el resto se descarga.
const INLINE = /^(image\/(jpeg|png|gif|webp)|audio\/[\w.+-]+|video\/(mp4|webm|ogg|3gpp)|application\/pdf)$/;

const gone = () => new Response("El archivo ya no está disponible (WhatsApp lo borra pasados unos días).", { status: 410 });

export async function GET(request: Request, ctx: { params: Promise<{ messageId: string; index: string }> }) {
  if (!(await getCurrentStaff())) return new Response("No autorizado", { status: 401 });
  const { messageId, index } = await ctx.params;
  if (!z.uuid().safeParse(messageId).success) return new Response("No encontrado", { status: 404 });

  const db = getDb();
  const [message] = await db.select({ media: messages.media }).from(messages).where(eq(messages.id, messageId));
  const attachment = message?.media?.attachments[Number(index)];
  if (!attachment?.url) return new Response("No encontrado", { status: 404 });

  let upstream: Response;
  try {
    upstream = await fetchAttachment(attachment.url, (await getZernioConnection(db))?.apiKey ?? null);
  } catch {
    return new Response("No se pudo descargar el archivo.", { status: 502 });
  }
  if (!upstream.ok) return gone();

  const bytes = new Uint8Array(await upstream.arrayBuffer());
  const type = baseMime(upstream.headers.get("content-type") ?? attachment.mimeType) || "application/octet-stream";
  const inline = INLINE.test(type);
  const name = encodeURIComponent(attachment.name ?? "adjunto");
  const headers = new Headers({
    "content-type": inline ? type : "application/octet-stream",
    "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
    "cache-control": "private, max-age=3600",
    "x-content-type-options": "nosniff",
    "accept-ranges": "bytes",
  });

  // Safari exige peticiones por rangos para reproducir audio y video.
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range) {
    const start = Number(range[1]);
    const end = Math.min(range[2] ? Number(range[2]) : bytes.length - 1, bytes.length - 1);
    if (start <= end) {
      headers.set("content-range", `bytes ${start}-${end}/${bytes.length}`);
      return new Response(bytes.slice(start, end + 1), { status: 206, headers });
    }
  }
  return new Response(bytes, { headers });
}
