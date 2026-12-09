import { afterEach, describe, expect, it, vi } from "vitest";
import { checkAgentModel } from "../src/agent/check";
import { createLlmClient, estimateCostCents, listModels, LlmError, lookupModelPrices, type Completion, type LlmClient } from "../src/agent/llm";
import { chatModelIds, getProvider, keyMismatch, providerFromUrl } from "../src/agent/providers";

afterEach(() => vi.unstubAllGlobals());

function stubFetch() {
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200 });
    }),
  );
  return bodies;
}

describe("cliente de IA", () => {
  it("con herramientas, si el modelo exige reasoning_effort none y la temperatura por defecto, ajusta ambas", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        bodies.push(body);
        if (body.reasoning_effort !== "none") {
          return new Response(JSON.stringify({ error: { message: "Function tools with reasoning_effort are not supported for gpt-6-luna in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'" } }), { status: 400 });
        }
        if ("temperature" in body) {
          return new Response(JSON.stringify({ error: { message: "Unsupported value: 'temperature' does not support 0.3 with this model." } }), { status: 400 });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: null, tool_calls: [{ id: "1", type: "function", function: { name: "x", arguments: "{}" } }] } }] }), { status: 200 });
      }),
    );
    const client = createLlmClient({ apiKey: "k", baseUrl: "https://api.openai.com/v1" });
    const tools = [{ type: "function" as const, function: { name: "x", description: "x", parameters: { type: "object" } } }];
    const input = { model: "gpt-6-luna", messages: [{ role: "user" as const, content: "hola" }], tools };
    expect((await client.complete(input)).toolCalls).toHaveLength(1);
    expect(bodies).toHaveLength(3);
    await client.complete(input);
    expect(bodies).toHaveLength(4);
    expect(bodies[3]).toMatchObject({ reasoning_effort: "none" });
    expect(bodies[3]).not.toHaveProperty("temperature");
  });

  it("si el modelo no admite la temperatura, repite sin ella y no vuelve a enviarla", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        bodies.push(body);
        if ("temperature" in body) {
          return new Response(JSON.stringify({ error: { message: "Unsupported value: 'temperature' does not support 0.3 with this model." } }), { status: 400 });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
      }),
    );
    const client = createLlmClient({ apiKey: "k", baseUrl: "https://api.openai.com/v1" });
    const input = { model: "gpt-6-luna", messages: [{ role: "user" as const, content: "hola" }] };
    expect((await client.complete(input)).content).toBe("ok");
    expect(bodies).toHaveLength(2);
    await client.complete(input);
    expect(bodies).toHaveLength(3);
    expect(bodies[2]).not.toHaveProperty("temperature");
  });

  it("pide el costo (usage) solo a OpenRouter: OpenAI rechaza ese parámetro", async () => {
    const bodies = stubFetch();
    const input = { model: "m", messages: [{ role: "user" as const, content: "hola" }] };
    await createLlmClient({ apiKey: "k" }).complete(input);
    await createLlmClient({ apiKey: "k", baseUrl: "https://api.openai.com/v1" }).complete(input);
    expect(bodies[0].usage).toEqual({ include: true });
    expect(bodies[1]).not.toHaveProperty("usage");
  });
});

describe("proveedores de IA", () => {
  it("deduce el proveedor por la URL y avisa si la clave es de otro", () => {
    expect(providerFromUrl("https://api.openai.com/v1/").id).toBe("openai");
    expect(providerFromUrl(null).id).toBe("other");
    expect(providerFromUrl("https://mi-servidor.com/v1").id).toBe("other");
    expect(keyMismatch("sk-or-v1-abc", getProvider("openai"))).toMatch(/OpenRouter/);
    expect(keyMismatch("sk-proj-abc", getProvider("openai"))).toBeNull();
    // Una clave "sk-" genérica puede ser de varios: no se acusa a nadie.
    expect(keyMismatch("sk-abc123", getProvider("deepseek"))).toBeNull();
    expect(keyMismatch("AIzaXYZ", getProvider("other"))).toBeNull();
  });

  it("de la lista de modelos deja solo los de conversación", () => {
    expect(chatModelIds(["gpt-6-luna", "text-embedding-3-small", "whisper-1", "models/gemini-2.5-flash", "gpt-6-luna"])).toEqual([
      "gemini-2.5-flash",
      "gpt-6-luna",
    ]);
  });

  it("lista los modelos con la clave del proveedor", async () => {
    const calls: { url: string; auth: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, auth: String((init.headers as Record<string, string>).authorization) });
        return new Response(JSON.stringify({ data: [{ id: "gpt-6-luna" }, { id: "tts-1" }] }), { status: 200 });
      }),
    );
    expect(await listModels({ apiKey: "k", baseUrl: "https://api.openai.com/v1" })).toEqual(["gpt-6-luna"]);
    expect(calls[0]).toEqual({ url: "https://api.openai.com/v1/models", auth: "Bearer k" });
  });
});

describe("costo y transcripción según el proveedor", () => {
  it("sin costo del proveedor, lo estima con el precio por millón de tokens", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1000, completion_tokens: 500 } }), { status: 200 })),
    );
    const client = createLlmClient({ apiKey: "k", baseUrl: "https://api.openai.com/v1", prices: { inPerM: 0.1, outPerM: 0.5 } });
    const res = await client.complete({ model: "gpt-6-luna", messages: [{ role: "user", content: "hola" }] });
    // 1000 × 0,1 + 500 × 0,5 = 350 USD por millón → 0,00035 USD → 0,035 centavos.
    expect(res.costCents).toBeCloseTo(0.035, 6);
    expect(estimateCostCents(null, 1000, 500)).toBe(0);
  });

  it("busca el precio público del modelo con el prefijo del proveedor", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "openai/gpt-6-luna", pricing: { prompt: "0.0000001", completion: "0.0000005" } }] }), { status: 200 })),
    );
    const prices = await lookupModelPrices("gpt-6-luna", "https://api.openai.com/v1");
    expect(prices?.inPerM).toBeCloseTo(0.1, 9);
    expect(prices?.outPerM).toBeCloseTo(0.5, 9);
    expect(await lookupModelPrices("otro-modelo", "https://api.openai.com/v1")).toBeNull();
    expect(await lookupModelPrices("llama", "https://mi-servidor.com/v1")).toBeNull();
  });

  it("un proveedor sin transcripción no ofrece transcribir", () => {
    expect(createLlmClient({ apiKey: "k", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" }).transcribe).toBeUndefined();
    expect(createLlmClient({ apiKey: "k", baseUrl: "https://api.openai.com/v1" }).transcribe).toBeTypeOf("function");
  });
});

describe("prueba del modelo para el agente", () => {
  const fake = (complete: LlmClient["complete"]): LlmClient => ({ complete });
  const reply = (toolCalls: Completion["toolCalls"]): Completion => ({ content: "OK", toolCalls, tokensIn: 0, tokensOut: 0, costCents: 0 });

  it("pasa si el modelo usa la herramienta de prueba", async () => {
    const ok = fake(async () => reply([{ id: "1", type: "function", function: { name: "anotar_prueba", arguments: '{"palabra":"OK"}' } }]));
    expect(await checkAgentModel(ok, "m")).toEqual({ ok: true });
  });

  it("un modelo que no usa herramientas o una clave inválida fallan de forma definitiva", async () => {
    expect(await checkAgentModel(fake(async () => reply([])), "m")).toMatchObject({ ok: false, definitive: true });
    const badKey = fake(async () => {
      throw new LlmError("La clave de IA no es válida (401).", 401);
    });
    expect(await checkAgentModel(badKey, "m")).toMatchObject({ ok: false, definitive: true, message: expect.stringMatching(/401/) });
  });

  it("un corte pasajero (sin conexión, 429, 5xx) no cuenta como definitivo", async () => {
    for (const status of [undefined, 429, 503]) {
      const down = fake(async () => {
        throw new LlmError("caído", status);
      });
      expect(await checkAgentModel(down, "m")).toMatchObject({ ok: false, definitive: false });
    }
  });
});
