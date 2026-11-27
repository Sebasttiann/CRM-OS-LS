import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { applyNichePack, previewNichePack } from "../src/niche/apply";
import { buildExternalAiPrompt, generateNichePack, NicheGenerationError } from "../src/niche/generate";
import { nichePackSchema } from "../src/niche/schema";
import { bundledNiches } from "../src/niche/packs";
import { appointments, businessSettings, contacts, pipelineStages, services } from "../src/db/schema";
import type { Completion, LlmClient } from "../src/agent/llm";
import { bookAppointment, findSlots } from "../src/scheduling/availability";
import type { Db } from "../src/db/client";
import { createTestDb } from "./helpers";

let db: Db;
beforeEach(async () => {
  ({ db } = await createTestDb());
  await applyNichePack(db, bundledNiches.dental, { businessName: "Clínica", timezone: "America/Lima" });
});

describe("cambiar de nicho", () => {
  it("el paquete 'Otro negocio de servicios' es válido", () => {
    expect(bundledNiches.general.terminology.contact).toBe("Cliente");
  });

  it("sin 'cambio limpio' solo agrega: no desactiva ni quita nada", async () => {
    await applyNichePack(db, bundledNiches.abogados);
    const active = await db.select().from(services).where(eq(services.active, true));
    expect(active.length).toBe(bundledNiches.dental.services.length + bundledNiches.abogados.services.length);
    const stages = await db.select().from(pipelineStages);
    expect(stages.length).toBeGreaterThan(bundledNiches.abogados.pipeline.length);
  });

  it("con 'cambio limpio': desactiva servicios, quita etapas, mueve contactos y conserva las citas", async () => {
    const [agendado] = await db.select().from(pipelineStages).where(eq(pipelineStages.key, "agendado"));
    const [ana] = await db.insert(contacts).values({ fullName: "Ana", stageId: agendado.id }).returning();
    const [cleaning] = await db.select().from(services).where(eq(services.name, "Limpieza dental"));
    const now = new Date("2026-12-07T08:00:00-05:00");
    const [slot] = await findSlots(db, { serviceId: cleaning.id, from: now, to: new Date(now.getTime() + 7 * 86400000), now });
    const appt = await bookAppointment(db, { contactId: ana.id, serviceId: cleaning.id, resourceId: slot.resourceId, startsAt: slot.startsAt, source: "staff", now });

    const preview = await previewNichePack(db, bundledNiches.abogados, { replace: true });
    expect(preview.servicesToDeactivate).toEqual(bundledNiches.dental.services.map((s) => s.name));
    expect(preview.stagesToRemove.find((s) => s.name === "Cita agendada")?.contacts).toBe(1);

    const result = await applyNichePack(db, bundledNiches.abogados, { replace: true });
    expect(result.servicesDeactivated).toBe(bundledNiches.dental.services.length);
    expect(result.stagesRemoved).toBe(preview.stagesToRemove.length);

    const stages = await db.select().from(pipelineStages);
    expect(stages.map((s) => s.key).sort()).toEqual(bundledNiches.abogados.pipeline.map((s) => s.key).sort());
    const [moved] = await db.select().from(contacts).where(eq(contacts.id, ana.id));
    const [first] = await db.select().from(pipelineStages).where(eq(pipelineStages.key, "consulta_inicial"));
    expect(moved.stageId).toBe(first.id);
    const [kept] = await db.select().from(appointments).where(eq(appointments.id, appt.id));
    expect(kept.status).toBe("scheduled");
    const [biz] = await db.select().from(businessSettings);
    expect(biz.nicheKey).toBe("abogados");

    // Volver al nicho anterior reactiva sus servicios.
    await applyNichePack(db, bundledNiches.dental, { replace: true });
    const [back] = await db.select().from(services).where(eq(services.name, "Limpieza dental"));
    expect(back.active).toBe(true);
  });
});

function scriptedLlm(replies: string[]) {
  let i = 0;
  const seen: number[] = [];
  const client: LlmClient = {
    async complete({ messages }): Promise<Completion> {
      seen.push(messages.length);
      const content = replies[i++];
      if (content === undefined) throw new Error("sin respuestas");
      return { content, toolCalls: [], tokensIn: 1, tokensOut: 1, costCents: 0 };
    },
  };
  return { client, seen };
}

describe("generador de nicho con IA", () => {
  const estetica = { ...bundledNiches.general, key: "estetica_facial", label: "Centro de estética facial" };

  it("acepta JSON aunque venga envuelto en ```json", async () => {
    const llm = scriptedLlm(["Aquí está:\n```json\n" + JSON.stringify(estetica) + "\n```"]);
    const { pack, attempts } = await generateNichePack(llm.client, { model: "m", description: "Centro de estética facial en Lima" });
    expect(pack.key).toBe("estetica_facial");
    expect(attempts).toBe(1);
  });

  it("si la IA se equivoca, le devuelve el error y acepta la corrección", async () => {
    const broken = { ...estetica, services: [] };
    const llm = scriptedLlm([JSON.stringify(broken), JSON.stringify(estetica)]);
    const { attempts } = await generateNichePack(llm.client, { model: "m", description: "Centro de estética facial en Lima" });
    expect(attempts).toBe(2);
    expect(llm.seen[1]).toBeGreaterThan(llm.seen[0]); // la segunda llamada incluye el error
  });

  it("tras 3 intentos fallidos da un error claro (y nunca aplica nada)", async () => {
    const llm = scriptedLlm(["no es json", "{}", '{"key":"X MAL"}']);
    await expect(generateNichePack(llm.client, { model: "m", description: "Centro de estética facial en Lima" })).rejects.toBeInstanceOf(NicheGenerationError);
  });

  it("el texto para tu propia IA trae el formato, un ejemplo válido y dónde describir el negocio", () => {
    const prompt = buildExternalAiPrompt();
    expect(prompt).toContain("availability_default");
    expect(prompt).toContain("ESCRIBE AQUÍ LA DESCRIPCIÓN");
    // El ejemplo incluido en las instrucciones es un paquete que pasa la validación real.
    const start = prompt.indexOf('{"key":"dental"');
    const example = prompt.slice(start, prompt.indexOf("\n\n---", start));
    expect(nichePackSchema.safeParse(JSON.parse(example)).success).toBe(true);
  });

  it("pide una descripción mínima", async () => {
    await expect(generateNichePack(scriptedLlm([]).client, { model: "m", description: "spa" })).rejects.toThrow(/detalle/);
  });
});
