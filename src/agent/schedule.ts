/**
 * Dispara al agente después de responder la petición (Next.js `after`): espera el debounce y
 * procesa los trabajos vencidos. En Vercel, el cron "tick" es la red de seguridad.
 * Solo para usar dentro de Server Actions o Route Handlers.
 */
import { after } from "next/server";
import { getDb } from "@/db/client";
import { enqueueAgentJob, processDueJobs } from "./queue";

export async function scheduleAgentReply(conversationId: string) {
  const db = getDb();
  const { debounceMs } = await enqueueAgentJob(db, conversationId);
  after(async () => {
    await new Promise((r) => setTimeout(r, debounceMs + 250));
    try {
      await processDueJobs(db);
    } catch (err) {
      console.error("[agente] error al procesar:", err instanceof Error ? err.message : err);
    }
  });
}
