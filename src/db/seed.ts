/**
 * Datos de demostración: aplica el paquete dental y crea unos contactos, una
 * conversación del Simulador y una cita. Solo actúa si la base está vacía.
 */
import { eq } from "drizzle-orm";
import { bundledNiches } from "../niche/packs";
import { applyNichePack } from "../niche/apply";
import type { Db } from "./client";
import {
  appointments,
  contacts,
  conversations,
  messages,
  pipelineStages,
  resources,
  services,
} from "./schema";

const HOUR = 60 * 60 * 1000;

export async function seedDemo(
  db: Db,
  options: { businessName?: string; timezone?: string } = {},
): Promise<{ seeded: boolean }> {
  const existing = await db.select({ id: contacts.id }).from(contacts).limit(1);
  if (existing.length > 0) return { seeded: false };

  await applyNichePack(db, bundledNiches.dental, {
    businessName: options.businessName ?? "Clínica Demo",
    timezone: options.timezone ?? "America/Lima",
  });

  const stages = await db.select().from(pipelineStages);
  const stageId = (key: string) => stages.find((s) => s.key === key)?.id;

  const [ana, luis, marta] = await db
    .insert(contacts)
    .values([
      {
        fullName: "Ana Torres",
        phone: "+51900000001",
        source: "simulator",
        stageId: stageId("agendado"),
        customFields: { motivo: "Limpieza dental", primera_vez: true },
      },
      {
        fullName: "Luis Rojas",
        phone: "+51900000002",
        source: "manual",
        stageId: stageId("nuevo"),
      },
      {
        fullName: "Marta Díaz",
        phone: "+51900000003",
        source: "whatsapp",
        stageId: stageId("paciente"),
        customFields: { motivo: "Control", primera_vez: false },
      },
    ])
    .returning();

  const [conversation] = await db
    .insert(conversations)
    .values({
      contactId: ana.id,
      channel: "simulator",
      provider: "simulator",
      externalId: `sim-${ana.id}`, // mismo formato que usa el Simulador
      unreadCount: 1,
      lastInboundAt: new Date(),
      lastMessageAt: new Date(),
    })
    .returning();

  const now = Date.now();
  await db.insert(messages).values([
    {
      conversationId: conversation.id,
      direction: "in",
      sender: "contact",
      body: "Hola, quisiera una limpieza dental",
      createdAt: new Date(now - 5 * 60 * 1000),
    },
    {
      conversationId: conversation.id,
      direction: "out",
      sender: "agent",
      body: "¡Hola Ana! Claro. ¿Es tu primera vez en la clínica?",
      createdAt: new Date(now - 4 * 60 * 1000),
    },
  ]);

  const [resource] = await db.select().from(resources).limit(1);
  const [cleaning] = await db.select().from(services).where(eq(services.name, "Limpieza dental"));
  if (resource && cleaning) {
    // Mañana, a una hora fija en UTC: es solo un dato de ejemplo.
    const start = new Date(now + 24 * HOUR);
    start.setUTCHours(15, 0, 0, 0);
    await db.insert(appointments).values({
      contactId: ana.id,
      serviceId: cleaning.id,
      resourceId: resource.id,
      startsAt: start,
      endsAt: new Date(start.getTime() + cleaning.durationMin * 60 * 1000),
      source: "staff",
    });
  }

  void luis;
  void marta;
  return { seeded: true };
}

// Ejecución directa: `tsx src/db/seed.ts`
const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("src/db/seed.ts");
async function main() {
  const { createDb } = await import("./client");
  const { db, sql } = createDb(undefined, { max: 1 });
  try {
    const result = await seedDemo(db);
    console.log(
      result.seeded
        ? "✓ Datos de demostración cargados"
        : "• La base ya tiene datos; no se hizo nada",
    );
  } finally {
    await sql.end();
  }
}

if (isMain) {
  main().catch((err) => {
    console.error("✗ Error al cargar datos:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
