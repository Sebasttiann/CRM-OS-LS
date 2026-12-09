/**
 * Comprueba que un modelo sirve para el agente: que responda y que sepa usar herramientas
 * (sin ellas no puede agendar, confirmar ni reagendar). Se usa en "Probar conexión" y al guardar.
 */
import { LlmError, type LlmClient, type ToolDefinition } from "./llm";

const TEST_TOOL: ToolDefinition = {
  type: "function",
  function: {
    name: "anotar_prueba",
    description: "Anota la palabra que te indiquen. Úsala siempre que te pidan anotar algo.",
    parameters: { type: "object", properties: { palabra: { type: "string" } }, required: ["palabra"] },
  },
};

export type ModelCheck =
  | { ok: true }
  /** `definitive`: el modelo o la clave no sirven tal como están (no es un corte pasajero). */
  | { ok: false; message: string; definitive: boolean };

export async function checkAgentModel(llm: LlmClient, model: string): Promise<ModelCheck> {
  try {
    const res = await llm.complete({
      model,
      messages: [{ role: "user", content: "Anota la palabra OK con la herramienta anotar_prueba." }],
      tools: [TEST_TOOL],
    });
    if (!res.toolCalls.some((c) => c.function.name === TEST_TOOL.function.name)) {
      return {
        ok: false,
        definitive: true,
        message: `${model} respondió, pero no usó la herramienta de prueba. Sin herramientas el agente no puede agendar, confirmar ni reagendar: elige otro modelo.`,
      };
    }
    return { ok: true };
  } catch (err) {
    const status = err instanceof LlmError ? err.status : undefined;
    // Sin conexión, 429 o fallos del proveedor (5xx) pueden ser pasajeros.
    const definitive = status !== undefined && status >= 400 && status < 500 && status !== 429;
    return { ok: false, definitive, message: err instanceof LlmError ? err.message : "No se pudo conectar con el proveedor de IA." };
  }
}
