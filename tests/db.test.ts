import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers";
import type { Db } from "../src/db/client";
import {
  agentJobs,
  appointments,
  availabilityRules,
  contacts,
  conversations,
  knowledgeEntries,
  pipelineStages,
  resources,
  services,
} from "../src/db/schema";
import { applyNichePack } from "../src/niche/apply";
import { bundledNiches } from "../src/niche/packs";
import { seedDemo } from "../src/db/seed";

let db: Db;
let pg: PGlite;

beforeAll(async () => {
  ({ db, pg } = await createTestDb());
});
afterAll(async () => {
  await pg.close();
});

describe("aplicar un paquete de nicho", () => {
  it("crea etapas, servicios, recurso y horario", async () => {
    const result = await applyNichePack(db, bundledNiches.dental, {
      businessName: "Clínica Test",
      timezone: "America/Lima",
    });
    expect(result.resourceCreated).toBe(true);
    expect(await db.select().from(pipelineStages)).toHaveLength(5);
    expect(await db.select().from(services)).toHaveLength(3);
    // lunes a viernes (2 franjas) + sábado (1 franja)
    expect(await db.select().from(availabilityRules)).toHaveLength(11);
  });

  it("es idempotente: aplicarlo dos veces no duplica nada", async () => {
    await applyNichePack(db, bundledNiches.dental);
    expect(await db.select().from(services)).toHaveLength(3);
    expect(await db.select().from(resources)).toHaveLength(1);
    expect(await db.select().from(knowledgeEntries)).toHaveLength(2);
  });

  it("cambiar de nicho conserva los datos existentes y suma los nuevos", async () => {
    await applyNichePack(db, bundledNiches.abogados);
    expect((await db.select().from(services)).length).toBe(5);
    expect(await db.select().from(resources)).toHaveLength(1);
  });
});

describe("reglas que la base de datos hace cumplir", () => {
  async function setup() {
    const [contact] = await db
      .insert(contacts)
      .values({ fullName: "Prueba", phone: `+519${Math.floor(Math.random() * 1e8)}` })
      .returning();
    const [resource] = await db.select().from(resources).limit(1);
    const [service] = await db.select().from(services).limit(1);
    return { contact, resource, service };
  }
  const at = (h: number, m = 0) => new Date(Date.UTC(2030, 0, 15, h, m));

  it("no permite dos citas activas solapadas en el mismo recurso", async () => {
    const { contact, resource, service } = await setup();
    const base = { contactId: contact.id, serviceId: service.id, resourceId: resource.id, source: "staff" as const };
    await db.insert(appointments).values({ ...base, startsAt: at(10), endsAt: at(10, 30) });
    await expect(
      db.insert(appointments).values({ ...base, startsAt: at(10, 15), endsAt: at(10, 45) }),
    ).rejects.toThrow();
  });

  it("permite citas consecutivas (una termina cuando empieza la otra)", async () => {
    const { contact, resource, service } = await setup();
    const base = { contactId: contact.id, serviceId: service.id, resourceId: resource.id, source: "staff" as const };
    await db.insert(appointments).values({ ...base, startsAt: at(12), endsAt: at(12, 30) });
    await expect(
      db.insert(appointments).values({ ...base, startsAt: at(12, 30), endsAt: at(13) }),
    ).resolves.toBeDefined();
  });

  it("una cita cancelada libera el horario", async () => {
    const { contact, resource, service } = await setup();
    const base = { contactId: contact.id, serviceId: service.id, resourceId: resource.id, source: "staff" as const };
    const [first] = await db
      .insert(appointments)
      .values({ ...base, startsAt: at(15), endsAt: at(15, 30) })
      .returning();
    await db.update(appointments).set({ status: "cancelled" }).where(eq(appointments.id, first.id));
    await expect(
      db.insert(appointments).values({ ...base, startsAt: at(15), endsAt: at(15, 30) }),
    ).resolves.toBeDefined();
  });

  it("solo puede haber un job pendiente por conversación (agrupa ráfagas)", async () => {
    const { contact } = await setup();
    const [conv] = await db
      .insert(conversations)
      .values({ contactId: contact.id, channel: "simulator", provider: "simulator" })
      .returning();
    await db.insert(agentJobs).values({ conversationId: conv.id, runAfter: new Date() });
    await expect(
      db.insert(agentJobs).values({ conversationId: conv.id, runAfter: new Date() }),
    ).rejects.toThrow();
    // Si el primero ya corrió, se puede encolar otro.
    await db.update(agentJobs).set({ status: "done" }).where(eq(agentJobs.conversationId, conv.id));
    await expect(
      db.insert(agentJobs).values({ conversationId: conv.id, runAfter: new Date() }),
    ).resolves.toBeDefined();
  });

  it("rechaza valores fuera de lo permitido", async () => {
    const { contact } = await setup();
    await expect(
      db.insert(conversations).values({
        contactId: contact.id,
        channel: "telegrama" as never,
        provider: "simulator",
      }),
    ).rejects.toThrow();
  });
});

describe("datos de demostración", () => {
  it("no hace nada si la base ya tiene contactos", async () => {
    const result = await seedDemo(db);
    expect(result.seeded).toBe(false);
  });

  it("carga datos en una base vacía", async () => {
    const fresh = await createTestDb();
    try {
      const result = await seedDemo(fresh.db);
      expect(result.seeded).toBe(true);
      expect(await fresh.db.select().from(contacts)).toHaveLength(3);
      expect(await fresh.db.select().from(appointments)).toHaveLength(1);
    } finally {
      await fresh.pg.close();
    }
  });
});
