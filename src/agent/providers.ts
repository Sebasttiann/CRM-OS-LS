/**
 * Proveedores de IA conocidos. Todos usan la API compatible con OpenAI; lo que cambia es la URL,
 * el formato del nombre del modelo, la clave y lo que cada uno acepta. "Otro" = cualquier URL.
 * El proveedor no se guarda: se deduce de la URL guardada.
 */

export type ProviderId = "openrouter" | "openai" | "groq" | "deepseek" | "gemini" | "other";

export type Provider = {
  id: ProviderId;
  label: string;
  baseUrl: string;
  /** Ejemplo del nombre de modelo, tal como lo espera este proveedor. */
  modelExample: string;
  keysUrl: string;
  /** Prefijo inequívoco de sus claves (para avisar si se pegó la de otro proveedor). */
  keyPrefix?: string;
  /** Devuelve el costo en cada respuesta (si no, se estima con el precio por millón). */
  reportsCost: boolean;
  /** Prefijo con el que OpenRouter publica sus modelos (para buscar el precio). */
  priceCatalogPrefix?: string;
  /** Modelo para transcribir notas de voz; `null` = el proveedor no transcribe. */
  transcriptionModel: string | null;
};

export const PROVIDERS: Provider[] = [
  {
    id: "openrouter",
    label: "OpenRouter (una clave para muchos modelos)",
    baseUrl: "https://openrouter.ai/api/v1",
    modelExample: "openai/gpt-6-luna",
    keysUrl: "https://openrouter.ai/keys",
    keyPrefix: "sk-or-",
    reportsCost: true,
    priceCatalogPrefix: "",
    transcriptionModel: "openai/whisper-large-v3",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    modelExample: "gpt-6-luna",
    keysUrl: "https://platform.openai.com/api-keys",
    keyPrefix: "sk-proj-",
    reportsCost: false,
    priceCatalogPrefix: "openai/",
    transcriptionModel: "whisper-1",
  },
  {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    modelExample: "llama-3.3-70b-versatile",
    keysUrl: "https://console.groq.com/keys",
    keyPrefix: "gsk_",
    reportsCost: false,
    transcriptionModel: "whisper-large-v3",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    modelExample: "deepseek-chat",
    keysUrl: "https://platform.deepseek.com/api_keys",
    reportsCost: false,
    priceCatalogPrefix: "deepseek/",
    transcriptionModel: null,
  },
  {
    id: "gemini",
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    modelExample: "gemini-2.5-flash",
    keysUrl: "https://aistudio.google.com/apikey",
    keyPrefix: "AIza",
    reportsCost: false,
    priceCatalogPrefix: "google/",
    transcriptionModel: null,
  },
  {
    id: "other",
    label: "Otro compatible con OpenAI",
    baseUrl: "",
    modelExample: "nombre-del-modelo",
    keysUrl: "",
    reportsCost: false,
    transcriptionModel: "whisper-1",
  },
];

const normalize = (url: string) => url.trim().replace(/\/+$/, "").toLowerCase();

export function getProvider(id: ProviderId): Provider {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1];
}

/** Deduce el proveedor a partir de la URL de la API. */
export function providerFromUrl(baseUrl: string | null | undefined): Provider {
  const url = normalize(baseUrl ?? "");
  return PROVIDERS.find((p) => p.baseUrl && normalize(p.baseUrl) === url) ?? getProvider("other");
}

/** Proveedor al que pertenece una clave, si su prefijo lo delata. */
export function providerFromKey(apiKey: string): Provider | null {
  const key = apiKey.trim();
  return PROVIDERS.find((p) => p.keyPrefix && key.startsWith(p.keyPrefix)) ?? null;
}

/** Aviso si la clave parece de otro proveedor; `null` si no hay nada que decir. */
export function keyMismatch(apiKey: string, provider: Provider): string | null {
  const owner = providerFromKey(apiKey);
  if (!owner || owner.id === provider.id || provider.id === "other") return null;
  return `Esta clave parece de ${owner.label.split(" (")[0]}, pero elegiste ${provider.label.split(" (")[0]}. Cambia el proveedor o pega la clave correcta.`;
}

/** Modelos que no sirven para conversar (embeddings, audio, imágenes…). */
const NOT_CHAT = /embed|tts|whisper|transcri|dall-e|image|audio|moderation|realtime|search|davinci|babbage|guard|vision-preview|aqa|imagen|veo/i;

/** Ordena y filtra los ids que devuelve `GET /models`. */
export function chatModelIds(ids: string[]): string[] {
  return [...new Set(ids.map((id) => id.replace(/^models\//, "")).filter((id) => id && !NOT_CHAT.test(id)))].sort();
}
