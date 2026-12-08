/**
 * Cliente mínimo para cualquier API compatible con OpenAI (OpenRouter por defecto).
 * Sin SDK: un `fetch` a /chat/completions con herramientas (function calling).
 */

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

/** Traduce los errores típicos a algo que se pueda mostrar (ver "Errores frecuentes"). */
function explain(status: number, body: string): string {
  if (status === 401) return "La clave de IA no es válida (401). Revísala en Ajustes → Agente.";
  if (status === 402) return "La cuenta de IA no tiene saldo (402). Recarga crédito en tu proveedor.";
  if (status === 404) return "El modelo no existe o no está disponible (404). Revisa el nombre del modelo.";
  if (status === 429) return "Demasiadas solicitudes al proveedor de IA (429). Se reintentará.";
  return `El proveedor de IA respondió ${status}: ${body.slice(0, 200)}`;
}

export function createLlmClient({ apiKey, baseUrl }: { apiKey: string; baseUrl?: string | null }): LlmClient {
  const root = (baseUrl || DEFAULT_LLM_BASE_URL).replace(/\/$/, "");
  const url = `${root}/chat/completions`;
  const transcriptionModel =
    process.env.TRANSCRIPTION_MODEL?.trim() || (root.includes("openrouter.ai") ? "openai/whisper-large-v3" : "whisper-1");
  return {
    async transcribe({ audio, filename }) {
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
    },
    async complete({ model, messages, tools }) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60_000);
      let res: Response;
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
            temperature: 0.3,
            // OpenRouter: incluye el costo en la respuesta (otros proveedores lo ignoran).
            usage: { include: true },
          }),
        });
      } catch (err) {
        throw new LlmError(
          err instanceof Error && err.name === "AbortError"
            ? "El proveedor de IA tardó demasiado en responder."
            : "No se pudo conectar con el proveedor de IA.",
        );
      } finally {
        clearTimeout(timer);
      }
      const text = await res.text();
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
      return {
        content: message.content ?? null,
        toolCalls: message.tool_calls ?? [],
        tokensIn: data.usage?.prompt_tokens ?? 0,
        tokensOut: data.usage?.completion_tokens ?? 0,
        costCents: typeof data.usage?.cost === "number" ? data.usage.cost * 100 : 0,
      };
    },
  };
}
