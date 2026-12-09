/**
 * Cliente mínimo para cualquier API compatible con OpenAI (OpenRouter por defecto).
 * Sin SDK: un `fetch` a /chat/completions con herramientas (function calling).
 * Lo que cambia entre proveedores está en `providers.ts`.
 */
import { chatModelIds, providerFromUrl } from "./providers";

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

export type ToolDefinition = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

export type Completion = {
  content: string | null;
  toolCalls: ToolCall[];
  tokensIn: number;
  tokensOut: number;
  /** Costo informado por el proveedor (OpenRouter lo da), en centavos de dólar. */
  costCents: number;
};

export type Transcription = { text: string; costCents: number };

export interface LlmClient {
  complete(input: { model: string; messages: ChatMessage[]; tools?: ToolDefinition[] }): Promise<Completion>;
  /** Pasa un audio a texto. */
  transcribe?(input: { audio: Blob; filename: string }): Promise<Transcription>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export const DEFAULT_LLM_BASE_URL = "https://openrouter.ai/api/v1";

/** Precio del modelo en USD por millón de tokens (para estimar el costo si el proveedor no lo da). */
export type ModelPrices = { inPerM: number; outPerM: number };

/** Costo estimado en centavos de dólar. */
export function estimateCostCents(prices: ModelPrices | null | undefined, tokensIn: number, tokensOut: number): number {
  if (!prices) return 0;
  return ((tokensIn * prices.inPerM + tokensOut * prices.outPerM) / 1_000_000) * 100;
}

/** Traduce los errores típicos a algo que se pueda mostrar (ver "Errores frecuentes"). */
function explain(status: number, body: string): string {
  if (status === 401) return "La clave de IA no es válida (401). Revísala en Ajustes → Agente.";
  if (status === 402) return "La cuenta de IA no tiene saldo (402). Recarga crédito en tu proveedor.";
  if (status === 404) return "El modelo no existe o no está disponible (404). Revisa el nombre del modelo.";
  if (status === 429) return "Demasiadas solicitudes al proveedor de IA (429). Se reintentará.";
  return `El proveedor de IA respondió ${status}: ${body.slice(0, 200)}`;
}

export function createLlmClient({
  apiKey,
  baseUrl,
  prices,
}: {
  apiKey: string;
  baseUrl?: string | null;
  prices?: ModelPrices | null;
}): LlmClient {
  const root = (baseUrl || DEFAULT_LLM_BASE_URL).replace(/\/$/, "");
  const url = `${root}/chat/completions`;
  const transcriptionModel = process.env.TRANSCRIPTION_MODEL?.trim() || providerFromUrl(root).transcriptionModel;
  // Ajustes que cada modelo exigió (se aprenden de sus errores 400 y se recuerdan en este cliente).
  const quirks = new Map<string, { noTemperature?: boolean; reasoningNone?: boolean }>();
  const transcribe = async ({ audio, filename }: { audio: Blob; filename: string }): Promise<Transcription> => {
      if (!transcriptionModel) throw new LlmError("Este proveedor de IA no transcribe audios.");
      const form = new FormData();
      form.set("model", transcriptionModel);
      form.set("file", audio, filename);
      let res: Response;
      try {
        res = await fetch(`${root}/audio/transcriptions`, {
          method: "POST",
          signal: AbortSignal.timeout(60_000),
          headers: { authorization: `Bearer ${apiKey}`, "x-title": "CRM Opensource" },
          body: form,
        });
      } catch {
        throw new LlmError("No se pudo conectar con el proveedor de IA para transcribir el audio.");
      }
      const body = await res.text();
      if (!res.ok) throw new LlmError(explain(res.status, body), res.status);
      let data: { text?: unknown; usage?: { cost?: number } };
      try {
        data = JSON.parse(body);
      } catch {
        throw new LlmError("Respuesta no válida al transcribir el audio.");
      }
      if (typeof data.text !== "string") throw new LlmError("La transcripción llegó vacía.");
      return { text: data.text.trim(), costCents: typeof data.usage?.cost === "number" ? data.usage.cost * 100 : 0 };
  };
  return {
    // Sin modelo de transcripción (Gemini, DeepSeek), las notas de voz quedan sin transcribir.
    ...(transcriptionModel ? { transcribe } : {}),
    async complete({ model, messages, tools }) {
      // Los modelos de razonamiento de OpenAI rechazan la temperatura distinta de 1 y, en
      // /chat/completions, las herramientas si no se pide `reasoning_effort: "none"`.
      // Si el proveedor responde 400 por eso, se repite con el ajuste que pide.
      const quirk = quirks.get(model) ?? {};
      quirks.set(model, quirk);
      let res: Response;
      let text: string;
      for (let attempt = 0; ; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 60_000);
        try {
          res = await fetch(url, {
            method: "POST",
            signal: controller.signal,
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${apiKey}`,
              "x-title": "CRM Opensource",
            },
            body: JSON.stringify({
              model,
              messages,
              ...(tools?.length ? { tools, tool_choice: "auto" } : {}),
              ...(quirk.noTemperature ? {} : { temperature: 0.3 }),
              ...(quirk.reasoningNone ? { reasoning_effort: "none" } : {}),
              // Solo OpenRouter entiende `usage` (devuelve el costo); OpenAI y otros lo rechazan con un 400.
              ...(root.includes("openrouter.ai") ? { usage: { include: true } } : {}),
            }),
          });
          text = await res.text();
        } catch (err) {
          throw new LlmError(
            err instanceof Error && err.name === "AbortError"
              ? "El proveedor de IA tardó demasiado en responder."
              : "No se pudo conectar con el proveedor de IA.",
          );
        } finally {
          clearTimeout(timer);
        }
        if (res.status === 400 && attempt < 2) {
          if (!quirk.reasoningNone && /reasoning_effort/i.test(text)) {
            quirk.reasoningNone = true;
            continue;
          }
          if (!quirk.noTemperature && /temperature/i.test(text)) {
            quirk.noTemperature = true;
            continue;
          }
        }
        break;
      }
      if (!res.ok) throw new LlmError(explain(res.status, text), res.status);

      let data: {
        choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
        error?: { message?: string };
      };
      try {
        data = JSON.parse(text);
      } catch {
        throw new LlmError("Respuesta no válida del proveedor de IA.");
      }
      if (data.error) throw new LlmError(`Error del proveedor de IA: ${data.error.message ?? "desconocido"}`);
      const message = data.choices?.[0]?.message;
      if (!message) throw new LlmError("El proveedor de IA no devolvió ninguna respuesta.");
      const tokensIn = data.usage?.prompt_tokens ?? 0;
      const tokensOut = data.usage?.completion_tokens ?? 0;
      return {
        content: message.content ?? null,
        toolCalls: message.tool_calls ?? [],
        tokensIn,
        tokensOut,
        // OpenRouter informa el costo; con los demás se estima con el precio por millón.
        costCents: typeof data.usage?.cost === "number" ? data.usage.cost * 100 : estimateCostCents(prices, tokensIn, tokensOut),
      };
    },
  };
}

/** Modelos de conversación que ofrece el proveedor con esa clave (`GET /models`). */
export async function listModels({ apiKey, baseUrl }: { apiKey: string; baseUrl?: string | null }): Promise<string[]> {
  const root = (baseUrl || DEFAULT_LLM_BASE_URL).replace(/\/$/, "");
  let res: Response;
  try {
    res = await fetch(`${root}/models`, { headers: { authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new LlmError("No se pudo conectar con el proveedor de IA.");
  }
  const text = await res.text();
  if (!res.ok) throw new LlmError(explain(res.status, text), res.status);
  try {
    const data = JSON.parse(text) as { data?: { id?: unknown }[] };
    return chatModelIds((data.data ?? []).map((m) => (typeof m.id === "string" ? m.id : "")));
  } catch {
    throw new LlmError("El proveedor de IA no devolvió la lista de modelos.");
  }
}

/**
 * Precio público del modelo según el catálogo de OpenRouter (no necesita clave).
 * `null` si no se encuentra: el admin puede escribirlo a mano.
 */
export async function lookupModelPrices(model: string, baseUrl?: string | null): Promise<ModelPrices | null> {
  const prefix = providerFromUrl(baseUrl || DEFAULT_LLM_BASE_URL).priceCatalogPrefix;
  if (prefix === undefined || !model.trim()) return null;
  const id = model.includes("/") ? model.trim() : `${prefix}${model.trim()}`;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: { id?: string; pricing?: { prompt?: string; completion?: string } }[] };
    const found = data.data?.find((m) => m.id === id);
    if (!found?.pricing) return null;
    const inPerM = Number(found.pricing.prompt) * 1_000_000;
    const outPerM = Number(found.pricing.completion) * 1_000_000;
    return Number.isFinite(inPerM) && Number.isFinite(outPerM) && inPerM >= 0 && outPerM >= 0 ? { inPerM, outPerM } : null;
  } catch {
    return null;
  }
}
