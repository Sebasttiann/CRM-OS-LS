/**
 * Tick cada minuto. Quién lo llama: pg_cron + pg_net (Supabase), Vercel Cron, el cron del
 * sistema o, en modo local, el propio `npm run local`. Protegido con CRON_SECRET.
 */
import { getDb } from "@/db/client";
import { isCronAuthorized } from "@/lib/cron-auth";
import { runTick } from "@/scheduling/tick";

async function handle(request: Request) {
  if (!isCronAuthorized(request)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const result = await runTick(getDb());
  return Response.json({ ok: true, ...result });
}

export const GET = handle;
export const POST = handle;
