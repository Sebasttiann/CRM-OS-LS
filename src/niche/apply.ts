/**
 * Aplica un paquete de nicho a la base de datos: etapas, servicios, horario,
 * configuración del agente y preguntas frecuentes. Es idempotente: se puede volver a
 * ejecutar sin duplicar nada (por eso sirve tanto para la instalación como para
 * cambiar de nicho desde el navegador).
 */
import { and, count, eq, inArray, notInArray } from "drizzle-orm";
import type { Db } from "../db/client";
import {
  agentConfig,
  availabilityRules,
  businessSettings,
  contacts,
  knowledgeEntries,
  pipelineStages,
  resourceServices,
  resources,
  services,
} from "../db/schema";
import { expandDays, nichePackSchema, type NichePack } from "./schema";

export type ApplyOptions = {
  businessName?: string;
  timezone?: string;
  /**
   * Cambio de nicho "limpio": desactiva los servicios que no están en el paquete y quita las
   * etapas que no están (sus contactos pasan a la primera etapa abierta). Citas, contactos,
   * conversaciones y preguntas frecuentes no se borran nunca.
   */
  replace?: boolean;
};

export type ApplyResult = {
  pack: NichePack;
  stages: number;
  servicesCreated: number;
  resourceCreated: boolean;
  faqCreated: number;
  servicesDeactivated: number;
  stagesRemoved: number;
};

/** `input` puede venir de un archivo, del navegador o de la IA: siempre se valida aquí. */
export async function applyNichePack(
  db: Db,
  input: unknown,
  options: ApplyOptions = {},
): Promise<ApplyResult> {
  const pack = nichePackSchema.parse(input);

  return db.transaction(async (tx) => {
    // 1. Negocio
    const businessPatch = {
      nicheKey: pack.key,
      nichePack: pack as unknown as Record<string, unknown>,
      ...(options.businessName ? { name: options.businessName } : {}),
      ...(options.timezone ? { timezone: options.timezone } : {}),
    };
    await tx
      .insert(businessSettings)
      .values({
        id: true,
        name: options.businessName ?? pack.label,
        timezone: options.timezone ?? "UTC",
        ...businessPatch,
      })
      .onConflictDoUpdate({ target: businessSettings.id, set: businessPatch });

    // 2. Etapas del pipeline (por clave)
    for (const [position, stage] of pack.pipeline.entries()) {
      await tx
        .insert(pipelineStages)
        .values({ key: stage.key, name: stage.name, kind: stage.kind, position })
        .onConflictDoUpdate({
          target: pipelineStages.key,
          set: { name: stage.name, kind: stage.kind, position },
        });
    }

    // 3. Servicios (por nombre; no se duplican)
    const existingServices = await tx.select().from(services);
    const byName = new Map(existingServices.map((s) => [s.name, s.id]));
    let servicesCreated = 0;
    for (const [position, svc] of pack.services.entries()) {
      if (byName.has(svc.name)) continue;
      const [row] = await tx
        .insert(services)
        .values({
          name: svc.name,
          description: svc.description,
          durationMin: svc.duration_min,
          bufferMin: svc.buffer_min ?? 0,
          priceCents: svc.price === undefined ? null : Math.round(svc.price * 100),
          position,
        })
        .returning({ id: services.id });
      byName.set(svc.name, row.id);
      servicesCreated++;
    }

    // 3b. Cambio de nicho limpio
    let servicesDeactivated = 0;
    let stagesRemoved = 0;
    if (options.replace) {
      const packNames = pack.services.map((s) => s.name);
      await tx.update(services).set({ active: true }).where(inArray(services.name, packNames));
      const off = await tx
        .update(services)
        .set({ active: false })
        .where(and(notInArray(services.name, packNames), eq(services.active, true)))
        .returning({ id: services.id });
      servicesDeactivated = off.length;

      const keep = pack.pipeline.map((s) => s.key);
      const old = await tx.select({ id: pipelineStages.id }).from(pipelineStages).where(notInArray(pipelineStages.key, keep));
      if (old.length) {
        const firstKey = (pack.pipeline.find((s) => s.kind === "open") ?? pack.pipeline[0]).key;
        const [first] = await tx.select({ id: pipelineStages.id }).from(pipelineStages).where(eq(pipelineStages.key, firstKey));
        const oldIds = old.map((s) => s.id);
        await tx.update(contacts).set({ stageId: first.id }).where(inArray(contacts.stageId, oldIds));
        await tx.delete(pipelineStages).where(inArray(pipelineStages.id, oldIds));
        stagesRemoved = old.length;
      }
    }

    // 4. Recurso por defecto con el horario del paquete (solo si no hay ninguno)
    let resourceCreated = false;
    const existingResources = await tx.select().from(resources);
    if (existingResources.length === 0) {
      const [resource] = await tx
        .insert(resources)
        .values({ name: "Agenda principal", kind: "person" })
        .returning();
      existingResources.push(resource);
      resourceCreated = true;

      const rules = Object.entries(pack.availability_default).flatMap(([dayKey, ranges]) =>
        expandDays(dayKey).flatMap((weekday) =>
          ranges.map((range) => {
            const [start, end] = range.split("-");
            return { resourceId: resource.id, weekday, startTime: start, endTime: end };
          }),
        ),
      );
      if (rules.length > 0) await tx.insert(availabilityRules).values(rules);
    }

    // 5. Cada recurso ofrece todos los servicios del paquete
    const links = existingResources.flatMap((r) =>
      pack.services.map((s) => ({ resourceId: r.id, serviceId: byName.get(s.name)! })),
    );
    if (links.length > 0) await tx.insert(resourceServices).values(links).onConflictDoNothing();

    // 6. Agente (no toca `enabled` ni `model`: eso lo decide el asistente de instalación)
    const agentPatch = {
      name: pack.agent.name,
      tone: pack.agent.tone,
      instructions: pack.agent.instructions,
      disclaimers: pack.agent.disclaimers,
      greeting: pack.agent.greeting,
      handoffMessage: pack.agent.handoff_message,
    };
    await tx
      .insert(agentConfig)
      .values({ id: true, ...agentPatch })
      .onConflictDoUpdate({ target: agentConfig.id, set: agentPatch });

    // 7. Preguntas frecuentes (por pregunta; no se duplican)
    const existingFaq = await tx.select({ q: knowledgeEntries.question }).from(knowledgeEntries);
    const known = new Set(existingFaq.map((f) => f.q));
    const newFaq = pack.faq.filter((f) => !known.has(f.q));
    if (newFaq.length > 0) {
      await tx
        .insert(knowledgeEntries)
        .values(newFaq.map((f) => ({ question: f.q, answer: f.a, category: "general" })));
    }

    return {
      pack,
      stages: pack.pipeline.length,
      servicesCreated,
      resourceCreated,
      faqCreated: newFaq.length,
      servicesDeactivated,
      stagesRemoved,
    };
  });
}

/** Lee el paquete guardado en la base (el que está activo en este negocio). */
export async function getActiveNichePack(db: Db): Promise<NichePack | null> {
  const [row] = await db
    .select({ pack: businessSettings.nichePack })
    .from(businessSettings)
    .where(eq(businessSettings.id, true));
  if (!row) return null;
  const parsed = nichePackSchema.safeParse(row.pack);
  return parsed.success ? parsed.data : null;
}

export type NichePreview = {
  pack: NichePack;
  servicesToCreate: string[];
  servicesToDeactivate: string[];
  stagesToCreate: string[];
  stagesToRemove: { name: string; contacts: number }[];
};

/** Qué cambiaría al aplicar el paquete (sin tocar nada). */
export async function previewNichePack(db: Db, input: unknown, options: { replace?: boolean } = {}): Promise<NichePreview> {
  const pack = nichePackSchema.parse(input);
  const [svc, stages] = await Promise.all([db.select().from(services), db.select().from(pipelineStages)]);
  const names = new Set(svc.map((s) => s.name));
  const packNames = new Set(pack.services.map((s) => s.name));
  const keys = new Set(stages.map((s) => s.key));
  const packKeys = new Set(pack.pipeline.map((s) => s.key));

  const removed = options.replace ? stages.filter((s) => !packKeys.has(s.key)) : [];
  const counts = removed.length
    ? await db
        .select({ stageId: contacts.stageId, n: count() })
        .from(contacts)
        .where(inArray(contacts.stageId, removed.map((s) => s.id)))
        .groupBy(contacts.stageId)
    : [];

  return {
    pack,
    servicesToCreate: pack.services.filter((s) => !names.has(s.name)).map((s) => s.name),
    servicesToDeactivate: options.replace ? svc.filter((s) => s.active && !packNames.has(s.name)).map((s) => s.name) : [],
    stagesToCreate: pack.pipeline.filter((s) => !keys.has(s.key)).map((s) => s.name),
    stagesToRemove: removed.map((s) => ({ name: s.name, contacts: counts.find((c) => c.stageId === s.id)?.n ?? 0 })),
  };
}
