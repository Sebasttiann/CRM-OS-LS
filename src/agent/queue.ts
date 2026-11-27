/**
 * Cola mínima en Postgres (tabla agent_jobs). Un solo trabajo pendiente por conversación:
 * cada mensaje nuevo empuja la hora de ejecución (debounce) y así una ráfaga de mensajes
 * recibe UNA respuesta. Los trabajos se toman con FOR UPDATE SKIP LOCKED: dos procesos
 * nunca atienden el mismo.
 */
import { and, eq, lt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agentJobs } from "@/db/schema";
import type { LlmClient } from "./llm";
import { getAgentSettings } from "./settings";
import { runAgentTurn, type TurnResult } from "./runner";

const MAX_ATTEMPTS = 3;
const STALE_MS = 5 * 60_000;

export async function enqueueAgentJob(db: Db, conversationId: string, now = new Date()) {
  const settings = await getAgentSettings(db);
  const debounce = (settings?.debounceSeconds ?? 6) * 1000;
  const runAfter = new Date(now.getTime() + debounce);
  await db
    .insert(agentJobs)
    .values({ conversationId, runAfter, status: "pending" })
    .onConflictDoUpdate({
      target: agentJobs.conversationId,
      targetWhere: sql`${agentJobs.status} = 'pending'`,
      set: { runAfter, updatedAt: now },
    });
  return { runAfter, debounceMs: debounce };
}

/** Toma el próximo trabajo vencido (o null). */
async function claimJob(db: Db, now: Date) {
  const rows = await db.execute(sql`
    update agent_jobs set status = 'running', locked_at = ${now.toISOString()}::timestamptz,
      attempts = attempts + 1, updated_at = ${now.toISOString()}::timestamptz
    where id = (
      select id from agent_jobs
      where status = 'pending' and run_after <= ${now.toISOString()}::timestamptz
      order by run_after
      for update skip locked
      limit 1
    )
    returning id, conversation_id, attempts`);
  const list = ((rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[])) as {
    id: string;
    conversation_id: string;
    attempts: number;
  }[];
  return list[0] ?? null;
}

/** Devuelve a "pendiente" los trabajos que quedaron colgados (el proceso murió a mitad). */
export async function releaseStaleJobs(db: Db, now = new Date()) {
  await db
    .update(agentJobs)
    .set({ status: "failed", lastError: "Se quedó colgado; se descartó", updatedAt: now })
    .where(and(eq(agentJobs.status, "running"), lt(agentJobs.lockedAt, new Date(now.getTime() - STALE_MS))));
}

export async function processDueJobs(db: Db, opts: { now?: Date; llm?: LlmClient; limit?: number } = {}) {
  const results: { jobId: string; result: TurnResult }[] = [];
  for (let i = 0; i < (opts.limit ?? 10); i++) {
    const now = opts.now ?? new Date();
    const job = await claimJob(db, now);
    if (!job) break;
    let result: TurnResult;
    try {
      result = await runAgentTurn(db, { conversationId: job.conversation_id, jobId: job.id, now, llm: opts.llm });
    } catch (err) {
      result = { outcome: "error", error: err instanceof Error ? err.message : "Error", retryable: true };
    }
    const failed = result.outcome === "error";
    const retry = result.outcome === "error" && result.retryable && job.attempts < MAX_ATTEMPTS;
    if (retry) {
      // Si llegó otro mensaje mientras tanto ya hay un pendiente: este se da por terminado.
      const [pending] = await db
        .select({ id: agentJobs.id })
        .from(agentJobs)
        .where(and(eq(agentJobs.conversationId, job.conversation_id), eq(agentJobs.status, "pending")));
      await db
        .update(agentJobs)
        .set(
          pending
            ? { status: "failed", lastError: result.outcome === "error" ? result.error : null, updatedAt: now }
            : { status: "pending", runAfter: new Date(now.getTime() + 30_000 * job.attempts), lastError: result.outcome === "error" ? result.error : null, updatedAt: now },
        )
        .where(eq(agentJobs.id, job.id));
    } else {
      await db
        .update(agentJobs)
        .set({ status: failed ? "failed" : "done", lastError: failed ? (result as { error: string }).error : null, updatedAt: now })
        .where(eq(agentJobs.id, job.id));
    }
    results.push({ jobId: job.id, result });
  }
  return results;
}
