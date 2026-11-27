/**
 * Generador de paquetes de nicho con IA: a partir de una descripción del negocio produce un
 * paquete que SIEMPRE pasa por la validación de Zod (y por `applyNichePack` al aplicarlo).
 * Si la IA se equivoca, se le devuelven los errores para que lo corrija.
 */
import type { ChatMessage, LlmClient } from "@/agent/llm";
import { bundledNiches } from "./packs";
import { nichePackSchema, type NichePack } from "./schema";

const MAX_ATTEMPTS = 3;

export class NicheGenerationError extends Error {}

export const NICHE_GENERATOR_INSTRUCTIONS = `Eres un consultor que configura un CRM de citas para negocios de servicios.
Devuelves SOLO un objeto JSON válido (sin texto alrededor, sin markdown) con este formato exacto:

- key: identificador en minúsculas, números, guion o guion bajo (ej. "estetica_facial").
- label: nombre del tipo de negocio.
- terminology: { contact, contacts, appointment, professional, service } en singular/plural natural del rubro.
- pipeline: 4 a 6 etapas { key, name, kind } donde kind es "open", "won" o "lost". Al menos una "won" y una "lost"; las "open" en el orden del proceso.
- custom_fields: 1 a 4 datos útiles del cliente { key, label, type ("text"|"boolean"|"number"|"date"|"select"), options? (solo select), agent_ask? }.
- services: 2 a 6 servicios { name, description?, duration_min (5–480), buffer_min?, price? (número, sin moneda) }. Si no conoces el precio, omítelo.
- agent: { name, tone, instructions, disclaimers (lista), greeting, handoff_message }. Las instrucciones explican qué preguntar y cómo agendar. Los disclaimers marcan los límites legales/profesionales del rubro (qué NO debe hacer el asistente).
- faq: 2 a 5 preguntas frecuentes { q, a }. Si la respuesta depende del negocio, usa "Completa aquí …".
- reminders: { before_hours: [24, 2] }.
- availability_default: horario típico, claves "mon".."sun" o rangos como "mon-fri", valores ["HH:MM-HH:MM", …].

Todo en español neutro. Ejemplo completo de un paquete válido (clínica dental):
${JSON.stringify(bundledNiches.dental)}`;

/** Quita ```json … ``` y texto alrededor si la IA lo agregó. */
function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("No hay un objeto JSON en la respuesta");
  return JSON.parse(body.slice(start, end + 1));
}

export async function generateNichePack(
  llm: LlmClient,
  input: { model: string; description: string; businessName?: string },
): Promise<{ pack: NichePack; attempts: number }> {
  const description = input.description.trim();
  if (description.length < 10) throw new NicheGenerationError("Describe tu negocio con un poco más de detalle.");

  const messages: ChatMessage[] = [
    { role: "system", content: NICHE_GENERATOR_INSTRUCTIONS },
    {
      role: "user",
      content: `Negocio${input.businessName ? ` "${input.businessName}"` : ""}: ${description}\n\nGenera el paquete de nicho.`,
    },
  ];

  let lastProblem = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await llm.complete({ model: input.model, messages });
    const text = res.content ?? "";
    let problem: string;
    try {
      const parsed = nichePackSchema.safeParse(extractJson(text));
      if (parsed.success) return { pack: parsed.data, attempts: attempt };
      problem = parsed.error.issues
        .slice(0, 10)
        .map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`)
        .join("\n");
    } catch (err) {
      problem = err instanceof Error ? err.message : "JSON no válido";
    }
    lastProblem = problem;
    messages.push({ role: "assistant", content: text });
    messages.push({ role: "user", content: `El JSON no es válido:\n${problem}\n\nCorrígelo y devuelve SOLO el JSON completo.` });
  }
  throw new NicheGenerationError(`La IA no logró un paquete válido tras ${MAX_ATTEMPTS} intentos. Último problema: ${lastProblem.slice(0, 300)}`);
}

/**
 * Texto para pegar en ChatGPT, Claude u otra IA con el plan de la propia persona (sin gastar
 * la API del CRM). Usa las mismas instrucciones que el generador interno.
 */
export function buildExternalAiPrompt(): string {
  return `${NICHE_GENERATOR_INSTRUCTIONS}

---
Describe aquí tu negocio (qué haces, ciudad, servicios, horarios, cuántas personas atienden):

[ESCRIBE AQUÍ LA DESCRIPCIÓN DE TU NEGOCIO]

Responde SOLO con el JSON, sin explicaciones.`;
}
