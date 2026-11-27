/** Procesa los trabajos pendientes del agente. Protegido con CRON_SECRET. */
import { getDb } from "@/db/client";
import { processDueJobs, releaseStaleJobs } from "@/agent/queue";
import { isCronAuthorized } from "@/lib/cron-auth";

export async function POST(request: Request) {
  if (!isCronAuthorized(request)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const db = getDb();
  await releaseStaleJobs(db);
  const results = await processDueJobs(db, { limit: 20 });
  return Response.json({ processed: results.length, outcomes: results.map((r) => r.result.outcome) });
}
