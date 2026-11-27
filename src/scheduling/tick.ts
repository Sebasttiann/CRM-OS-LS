/** El "tick" que corre cada minuto: respuestas pendientes del agente, recordatorios y latido. */
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { businessSettings } from "@/db/schema";
import { processDueJobs, releaseStaleJobs } from "@/agent/queue";
import { sendDueReminders, type ReminderSummary } from "./reminders";

export async function runTick(db: Db, now = new Date()) {
  // Recién desplegado y sin pasar por /setup todavía no hay negocio: nada que hacer. El cron ya
  // llama cada minuto desde el despliegue, así que esto no debe fallar.
  const [business] = await db.select({ id: businessSettings.id }).from(businessSettings).limit(1);
  if (!business) {
    const reminders: ReminderSummary = { sent: 0, skipped: 0, failed: 0 };
    return { agentJobs: 0, reminders, configured: false };
  }

  await releaseStaleJobs(db, now);
  const jobs = await processDueJobs(db, { limit: 20 });
  const reminders = await sendDueReminders(db, now);
  await db.update(businessSettings).set({ lastTickAt: now }).where(eq(businessSettings.id, true));
  return { agentJobs: jobs.length, reminders, configured: true };
}
