"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { agentConfig } from "@/db/schema";
import { checkAgentModel } from "@/agent/check";
import { createLlmClient, listModels, LlmError, lookupModelPrices } from "@/agent/llm";
import { getProvider, keyMismatch, PROVIDERS, providerFromUrl, type ProviderId } from "@/agent/providers";
import { effectiveBaseUrl, getAgentSettings, resolveLlmCredentials } from "@/agent/settings";
import { canEncrypt, CryptoError, encrypt } from "@/lib/crypto";
import type { FormState } from "@/lib/form-state";
import { requireAdmin } from "@/lib/session";

const configSchema = z.object({
  name: z.string().trim().min(1, "Ponle un nombre al agente.").max(60),
  tone: z.string().trim().max(200).optional(),
  instructions: z.string().trim().min(10, "Escribe instrucciones (al menos una frase).").max(4000),
  disclaimers: z.string().max(2000).optional(),
  greeting: z.string().trim().max(500).optional(),
  handoffMessage: z.string().trim().min(1, "Escribe el mensaje de traspaso.").max(500),
  model: z.string().trim().max(120).optional(),
  provider: z.enum(PROVIDERS.map((p) => p.id) as [ProviderId, ...ProviderId[]]).default("openrouter"),
  llmBaseUrl: z.union([z.literal(""), z.url("URL no válida (debe empezar con https://).")]).optional(),
  priceIn: z.union([z.literal(""), z.coerce.number().min(0, "El precio no puede ser negativo.").max(10_000)]).optional(),
  priceOut: z.union([z.literal(""), z.coerce.number().min(0, "El precio no puede ser negativo.").max(10_000)]).optional(),
  apiKey: z.string().trim().max(500).optional(),
  clearKey: z.string().optional(),
  maxToolRounds: z.coerce.number().int().min(1).max(10),
  debounceSeconds: z.coerce.number().int().min(0).max(60),
  dailyBudget: z.coerce.number().min(0, "El tope no puede ser negativo.").max(1000),
  enabled: z.string().optional(),
});

export async function saveAgentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = configSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const d = parsed.data;
  const provider = getProvider(d.provider);
  // Con un proveedor conocido la URL es la suya; con "Otro" la escribe el admin.
  const baseUrl = provider.id === "other" ? d.llmBaseUrl || "" : provider.baseUrl;
  if (provider.id === "other" && !baseUrl) return { error: "Con “Otro” escribe la URL de la API." };
  if (d.apiKey) {
    const mismatch = keyMismatch(d.apiKey, provider);
    if (mismatch) return { error: mismatch };
  }

  let keyPatch: { llmApiKeyEncrypted?: string | null } = {};
  if (d.clearKey === "on") keyPatch = { llmApiKeyEncrypted: null };
  else if (d.apiKey) {
    if (!canEncrypt()) {
      return { error: "Para guardar la clave aquí falta ENCRYPTION_KEY en las variables de entorno. Alternativa: define LLM_API_KEY." };
    }
    try {
      keyPatch = { llmApiKeyEncrypted: encrypt(d.apiKey) };
    } catch (err) {
      return { error: err instanceof CryptoError ? err.message : "No se pudo cifrar la clave." };
    }
  }

  const enabled = d.enabled === "on";
  const db = getDb();
  const current = await getAgentSettings(db);
  const willHaveKey = keyPatch.llmApiKeyEncrypted !== undefined ? Boolean(keyPatch.llmApiKeyEncrypted) || Boolean(process.env.LLM_API_KEY) : Boolean(resolveLlmCredentials(current));
  if (enabled && (!willHaveKey || !d.model)) {
    return { error: "Para activar el agente necesitas una clave de IA y el nombre del modelo." };
  }

  // Precio para estimar el gasto: el escrito a mano, o el público si cambió el modelo o no hay.
  const model = d.model ?? "";
  let prices: { inPerM: number; outPerM: number } | null =
    typeof d.priceIn === "number" && typeof d.priceOut === "number" ? { inPerM: d.priceIn, outPerM: d.priceOut } : null;
  const modelChanged = model !== current?.model || baseUrl !== (current?.llmBaseUrl ?? "");
  if (!provider.reportsCost && model && (!prices || modelChanged)) prices = (await lookupModelPrices(model, baseUrl)) ?? prices;
  if (provider.reportsCost) prices = null;

  await db
    .update(agentConfig)
    .set({
      enabled,
      name: d.name,
      tone: d.tone || null,
      instructions: d.instructions,
      disclaimers: (d.disclaimers ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 20),
      greeting: d.greeting || null,
      handoffMessage: d.handoffMessage,
      model,
      llmBaseUrl: baseUrl || null,
      llmPriceInPerM: prices ? String(prices.inPerM) : null,
      llmPriceOutPerM: prices ? String(prices.outPerM) : null,
      maxToolRounds: d.maxToolRounds,
      debounceSeconds: d.debounceSeconds,
      dailyBudgetCents: Math.round(d.dailyBudget * 100),
      ...keyPatch,
    })
    .where(eq(agentConfig.id, true));
  // Si se activa o cambia la IA, se prueba antes de dejarlo atendiendo: un modelo que no sirve
  // (clave inválida, sin herramientas…) deja el agente desactivado en vez de fallar con clientes.
  const warnings: string[] = [];
  const aiChanged = modelChanged || keyPatch.llmApiKeyEncrypted !== undefined || !current?.enabled;
  if (enabled && aiChanged) {
    const saved = await getAgentSettings(db);
    const creds = resolveLlmCredentials(saved);
    const check = creds ? await checkAgentModel(createLlmClient(creds), model) : null;
    if (check && !check.ok) {
      if (check.definitive) {
        await db.update(agentConfig).set({ enabled: false }).where(eq(agentConfig.id, true));
        warnings.push(`Guardado, pero el agente quedó desactivado porque la prueba falló: ${check.message}`);
      } else {
        warnings.push(`Guardado y activado, pero no se pudo probar el modelo ahora (${check.message}). Usa “Probar conexión” en un rato.`);
      }
    }
  }
  if (!provider.reportsCost && model && !prices) {
    warnings.push("No encontré el precio de este modelo: escríbelo para que funcione el tope diario.");
  }
  revalidatePath("/settings/agente");
  revalidatePath("/status");
  return { ok: true, ...(warnings.length ? { warning: warnings.join(" ") } : {}) };
}

export type ModelListState = { models?: string[]; error?: string };

/** Trae los modelos del proveedor elegido con la clave escrita o, si no, la guardada. */
export async function listModelsAction(_prev: ModelListState, formData: FormData): Promise<ModelListState> {
  await requireAdmin();
  const provider = getProvider(String(formData.get("provider") ?? "") as ProviderId);
  const baseUrl = provider.id === "other" ? String(formData.get("llmBaseUrl") ?? "").trim() : provider.baseUrl;
  if (!baseUrl) return { error: "Escribe primero la URL de la API." };
  const typed = String(formData.get("apiKey") ?? "").trim();
  if (typed) {
    const mismatch = keyMismatch(typed, provider);
    if (mismatch) return { error: mismatch };
  }
  const settings = await getAgentSettings(getDb());
  const saved = resolveLlmCredentials(settings);
  // La clave guardada solo sirve si es del mismo proveedor.
  const apiKey = typed || (saved && providerFromUrl(effectiveBaseUrl(settings)).id === provider.id ? saved.apiKey : "");
  if (!apiKey) return { error: "Pega la clave de este proveedor para ver sus modelos." };
  try {
    const models = await listModels({ apiKey, baseUrl });
    return models.length ? { models } : { error: "El proveedor no devolvió modelos de conversación." };
  } catch (err) {
    return { error: err instanceof LlmError ? err.message : "No se pudo obtener la lista de modelos." };
  }
}

/** Prueba la clave y el modelo guardados: que responda y que sepa usar herramientas. */
export async function testConnectionAction(): Promise<FormState> {
  await requireAdmin();
  const settings = await getAgentSettings(getDb());
  const creds = resolveLlmCredentials(settings);
  if (!creds) return { error: "No hay clave de IA guardada. Guárdala primero." };
  if (!settings?.model) return { error: "Falta el nombre del modelo. Guárdalo primero." };
  const check = await checkAgentModel(createLlmClient(creds), settings.model);
  return check.ok ? { ok: true, warning: `Conexión correcta con ${settings.model}: responde y sabe usar herramientas.` } : { error: check.message };
}
