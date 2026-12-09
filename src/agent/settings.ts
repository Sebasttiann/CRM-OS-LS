/** Configuración del agente + resolución de la clave de IA (base cifrada → variable de entorno). */
import { gte, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agentConfig, agentRuns } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import { localDateOf, startOfLocalDay } from "@/scheduling/time";
import { DEFAULT_LLM_BASE_URL, type ModelPrices } from "./llm";

export type AgentSettings = typeof agentConfig.$inferSelect;

export async function getAgentSettings(db: Db): Promise<AgentSettings | null> {
  const [row] = await db.select().from(agentConfig).limit(1);
  return row ?? null;
}

export type LlmCredentials = { apiKey: string; baseUrl: string; source: "base" | "env"; prices: ModelPrices | null };

/** URL de la API en uso: la guardada, la variable LLM_BASE_URL u OpenRouter. */
export function effectiveBaseUrl(settings: AgentSettings | null): string {
  return settings?.llmBaseUrl?.trim() || process.env.LLM_BASE_URL?.trim() || DEFAULT_LLM_BASE_URL;
}

/** Precio guardado del modelo, si lo hay. */
export function modelPrices(settings: AgentSettings | null): ModelPrices | null {
  if (settings?.llmPriceInPerM == null || settings.llmPriceOutPerM == null) return null;
  return { inPerM: Number(settings.llmPriceInPerM), outPerM: Number(settings.llmPriceOutPerM) };
}

/** Devuelve la clave a usar o `null`. Nunca la imprime. */
export function resolveLlmCredentials(settings: AgentSettings | null): LlmCredentials | null {
  const baseUrl = effectiveBaseUrl(settings);
  const prices = modelPrices(settings);
  if (settings?.llmApiKeyEncrypted) {
    try {
      return { apiKey: decrypt(settings.llmApiKeyEncrypted), baseUrl, source: "base", prices };
    } catch {
      // ENCRYPTION_KEY cambió: se intenta con la variable de entorno.
    }
  }
  const env = process.env.LLM_API_KEY?.trim();
  return env ? { apiKey: env, baseUrl, source: "env", prices } : null;
}

/** Gasto de hoy (zona del negocio) en centavos. */
export async function spentTodayCents(db: Db, timezone: string, now = new Date()): Promise<number> {
  const since = startOfLocalDay(timezone, localDateOf(timezone, now));
  const [{ total }] = await db
    .select({ total: sql<string>`coalesce(sum(${agentRuns.costCents}), 0)` })
    .from(agentRuns)
    .where(gte(agentRuns.createdAt, since));
  return Number(total);
}

/**
 * Si el agente NO puede responder por su configuración, explica por qué (para mostrarlo en el
 * Simulador y en la Bandeja). `null` = listo para responder.
 */
export function agentBlockedReason(settings: AgentSettings | null): string | null {
  if (!settings?.enabled) return "El agente IA está desactivado: nadie responde automáticamente.";
  if (!resolveLlmCredentials(settings)) return "El agente IA está activado pero no tiene clave de IA.";
  if (!settings.model.trim()) return "El agente IA está activado pero falta el nombre del modelo.";
  return null;
}
