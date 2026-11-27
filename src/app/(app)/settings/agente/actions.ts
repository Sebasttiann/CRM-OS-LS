"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { agentConfig } from "@/db/schema";
import { createLlmClient, LlmError } from "@/agent/llm";
import { getAgentSettings, resolveLlmCredentials } from "@/agent/settings";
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
  llmBaseUrl: z.union([z.literal(""), z.url("URL no válida (debe empezar con https://).")]).optional(),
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
      model: d.model ?? "",
      llmBaseUrl: d.llmBaseUrl || null,
      maxToolRounds: d.maxToolRounds,
      debounceSeconds: d.debounceSeconds,
      dailyBudgetCents: Math.round(d.dailyBudget * 100),
      ...keyPatch,
    })
    .where(eq(agentConfig.id, true));
  revalidatePath("/settings/agente");
  revalidatePath("/status");
  return { ok: true };
}

/** Prueba la clave y el modelo guardados con un mensaje mínimo. */
export async function testConnectionAction(): Promise<FormState> {
  await requireAdmin();
  const settings = await getAgentSettings(getDb());
  const creds = resolveLlmCredentials(settings);
  if (!creds) return { error: "No hay clave de IA guardada. Guárdala primero." };
  if (!settings?.model) return { error: "Falta el nombre del modelo. Guárdalo primero." };
  try {
    const res = await createLlmClient(creds).complete({
      model: settings.model,
      messages: [{ role: "user", content: "Responde solo con la palabra: OK" }],
    });
    return { ok: true, warning: `Conexión correcta con ${settings.model}. Respondió: "${(res.content ?? "").slice(0, 40)}"` };
  } catch (err) {
    return { error: err instanceof LlmError ? err.message : "No se pudo conectar con el proveedor de IA." };
  }
}
