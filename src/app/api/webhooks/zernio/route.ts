/** Webhook de Zernio. Configura en Zernio esta URL y el mismo secreto que en Ajustes → WhatsApp. */
import { getDb } from "@/db/client";
import { handleZernioWebhook } from "@/channels/zernio-webhook";
import { scheduleAgentReply } from "@/agent/schedule";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const result = await handleZernioWebhook(getDb(), { rawBody, signature: request.headers.get("x-zernio-signature") });
  if (result.replyTo) await scheduleAgentReply(result.replyTo);
  return Response.json(result.body, { status: result.status });
}
