/**
 * Formato del paquete de nicho. Se valida con Zod antes de aplicarlo, tanto si viene
 * de un archivo del repo, de lo que edita el usuario o de lo que genera la IA.
 * Ver docs/ESPECIFICACION.md, punto 5.
 */
import { z } from "zod";

const slug = z
  .string()
  .min(1)
  .regex(/^[a-z0-9_-]+$/, "Usa minúsculas, números, guiones o guion bajo");

const timeRange = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/, "Formato HH:MM-HH:MM");

export const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export const nichePackSchema = z.object({
  key: slug,
  label: z.string().min(1),
  terminology: z.object({
    contact: z.string().min(1),
    contacts: z.string().min(1),
    appointment: z.string().min(1),
    professional: z.string().min(1),
    service: z.string().min(1),
  }),
  pipeline: z
    .array(
      z.object({
        key: slug,
        name: z.string().min(1),
        kind: z.enum(["open", "won", "lost"]),
      }),
    )
    .min(2),
  custom_fields: z
    .array(
      z.object({
        key: slug,
        label: z.string().min(1),
        type: z.enum(["text", "boolean", "number", "date", "select"]),
        options: z.array(z.string()).optional(),
        required: z.boolean().optional(),
        /** Si es true, el agente intenta averiguar este dato en la conversación. */
        agent_ask: z.boolean().optional(),
      }),
    )
    .default([]),
  services: z
    .array(
      z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        duration_min: z.number().int().min(5).max(480),
        buffer_min: z.number().int().min(0).optional(),
        price: z.number().nonnegative().optional(),
      }),
    )
    .min(1),
  agent: z.object({
    name: z.string().min(1),
    tone: z.string().min(1),
    instructions: z.string().min(1),
    disclaimers: z.array(z.string()).default([]),
    greeting: z.string().min(1),
    handoff_message: z.string().min(1),
  }),
  faq: z.array(z.object({ q: z.string().min(1), a: z.string().min(1) })).default([]),
  reminders: z.object({ before_hours: z.array(z.number().positive()) }).default({
    before_hours: [24, 2],
  }),
  /** Claves: "mon", "tue"… o rangos "mon-fri". Valores: ["09:00-13:00", …] */
  availability_default: z.record(z.string(), z.array(timeRange)),
});

export type NichePack = z.infer<typeof nichePackSchema>;

/** Expande "mon-fri" → [1,2,3,4,5]; "sat" → [6]. 0 = domingo. */
export function expandDays(key: string): number[] {
  const parts = key.split("-");
  const idx = (d: string) => {
    const i = DAY_KEYS.indexOf(d as (typeof DAY_KEYS)[number]);
    if (i < 0) throw new Error(`Día no válido: "${d}" (usa ${DAY_KEYS.join(", ")})`);
    return i;
  };
  if (parts.length === 1) return [idx(parts[0])];
  if (parts.length !== 2) throw new Error(`Rango de días no válido: "${key}"`);
  const [from, to] = [idx(parts[0]), idx(parts[1])];
  const days: number[] = [];
  // Recorre en círculo para admitir rangos como "fri-mon".
  for (let d = from; ; d = (d + 1) % 7) {
    days.push(d);
    if (d === to) break;
  }
  return days;
}
