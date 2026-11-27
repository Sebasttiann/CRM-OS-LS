/**
 * Adaptador de Zernio (https://zernio.com): una API para la bandeja de WhatsApp, Instagram y
 * Messenger. Referencia: https://zernio.com/openapi.yaml
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { ChannelError, type ChannelAdapter, type SendResult, type TemplateMessage } from "./index";
import { parseAttachments, type OutgoingFile } from "./media";
import { parseTemplates } from "./templates";

export const ZERNIO_BASE_URL = "https://zernio.com/api/v1";

type ZernioOptions = { apiKey: string; accountId: string; fetchImpl?: typeof fetch; baseUrl?: string };

function explain(status: number): string {
  if (status === 401 || status === 403) return "Zernio rechazó la clave de API (revisa que esté completa y activa).";
  if (status === 404) return "Zernio no encontró la conversación o la cuenta (revisa el Account ID).";
  if (status === 429) return "Zernio limitó los envíos por un momento (429). Se reintentará.";
  return `Zernio respondió ${status}.`;
}

export function createZernioAdapter({ apiKey, accountId, fetchImpl = fetch, baseUrl = ZERNIO_BASE_URL }: ZernioOptions) {
  async function request(path: string, init: { method: "GET" | "POST"; body?: unknown; form?: FormData; query?: Record<string, string>; idempotencyKey?: string }) {
    const url = new URL(`${baseUrl}/${path}`);
    for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: init.method,
        headers: {
          authorization: `Bearer ${apiKey}`,
          accept: "application/json",
          ...(init.body ? { "content-type": "application/json" } : {}),
          ...(init.idempotencyKey ? { "idempotency-key": init.idempotencyKey } : {}),
        },
        // Con FormData, fetch pone solo el content-type con su separador.
        body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined),
        signal: AbortSignal.timeout(init.form ? 50_000 : 25_000),
      });
    } catch {
      throw new ChannelError("No se pudo conectar con Zernio.");
    }
    if (!res.ok) throw new ChannelError(explain(res.status));
    try {
      return (await res.json()) as Record<string, unknown>;
    } catch {
      throw new ChannelError("Zernio devolvió una respuesta no válida.");
    }
  }

  async function postMessage(conversationId: string | null, payload: Record<string, unknown> | FormData): Promise<SendResult> {
    if (!conversationId) throw new ChannelError("Esta conversación no está vinculada a WhatsApp.");
    const result = await request(`inbox/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      ...(payload instanceof FormData ? { form: payload } : { body: { accountId, ...payload } }),
      idempotencyKey: crypto.randomUUID(),
    });
    const data = (result.data ?? {}) as { messageId?: unknown; partialFailure?: unknown; attachments?: unknown };
    if (result.success !== true || typeof data.messageId !== "string" || !data.messageId || data.partialFailure) {
      throw new ChannelError("Zernio no confirmó el envío. Revisa la conversación antes de reintentar.");
    }
    const attachments = parseAttachments(data.attachments);
    return { externalId: data.messageId, status: "sent", ...(attachments.length ? { attachments } : {}) };
  }

  return {
    provider: "zernio",
    sendText: ({ externalConversationId, text }) => postMessage(externalConversationId, { message: text }),
    sendMedia: ({ externalConversationId, file, text }: { externalConversationId: string | null; file: OutgoingFile; text?: string }) => {
      const form = new FormData();
      form.set("accountId", accountId);
      if (text) form.set("message", text);
      form.set("attachment", new Blob([new Uint8Array(file.data)], { type: file.mimeType }), file.name);
      // Zernio convierte la grabación del navegador al formato de nota de voz de WhatsApp.
      if (file.voiceNote) form.set("voiceNote", "true");
      return postMessage(externalConversationId, form);
    },
    sendTemplate: ({ externalConversationId, template }: { externalConversationId: string | null; template: TemplateMessage }) =>
      postMessage(externalConversationId, {
        template: {
          elements: [
            {
              name: template.name,
              language: template.language,
              components: template.params.length
                ? [{
                      type: "body",
                      parameters: template.params.map((text, i) => ({
                        type: "text",
                        ...(template.paramNames ? { parameter_name: template.paramNames[i] } : {}),
                        text,
                      })),
                    }]
                : [],
            },
          ],
        },
      }),
    async listTemplates() {
      const result = await request("whatsapp/templates", { method: "GET", query: { accountId, status: "APPROVED" } });
      return parseTemplates(result.templates);
    },
    /** Comprueba clave y cuenta sin enviar nada. */
    async ping() {
      await request("inbox/conversations", { method: "GET", query: { accountId, limit: "1" } });
    },
  } satisfies ChannelAdapter & { ping(): Promise<void> };
}

/** Firma del webhook: HMAC-SHA256 (hex) del cuerpo crudo con el secreto, en `X-Zernio-Signature`. */
export function verifyZernioSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.trim().toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

export function signZernioBody(rawBody: string, secret: string) {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}
