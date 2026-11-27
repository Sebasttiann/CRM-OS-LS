/**
 * Contactos: crear, editar, cambiar de etapa y validar los campos personalizados del nicho.
 */
import { and, asc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { contacts, pipelineStages, type ContactSource } from "@/db/schema";
import { normalizePhone } from "@/lib/phone";
import type { NichePack } from "@/niche/schema";
import { logActivity } from "./activities";

export class ContactError extends Error {}

export type CustomFieldDef = NichePack["custom_fields"][number];

/** Valida los campos personalizados según el paquete de nicho. Ignora claves desconocidas. */
export function parseCustomFields(defs: CustomFieldDef[], raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const def of defs) {
    const value = raw[def.key];
    const empty = value === undefined || value === null || value === "";
    if (empty) {
      if (def.required && def.type !== "boolean") throw new ContactError(`Falta "${def.label}".`);
      if (def.type === "boolean") out[def.key] = false;
      continue;
    }
    switch (def.type) {
      case "text":
        out[def.key] = String(value).trim().slice(0, 500);
        break;
      case "boolean":
        out[def.key] = value === true || value === "on" || value === "true";
        break;
      case "number": {
        const n = Number(value);
        if (!Number.isFinite(n)) throw new ContactError(`"${def.label}" debe ser un número.`);
        out[def.key] = n;
        break;
      }
      case "date":
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) throw new ContactError(`"${def.label}" debe ser una fecha.`);
        out[def.key] = String(value);
        break;
      case "select":
        if (!def.options?.includes(String(value))) throw new ContactError(`Opción no válida en "${def.label}".`);
        out[def.key] = String(value);
        break;
    }
  }
  return out;
}

export async function firstStageId(db: Db): Promise<string | null> {
  const [stage] = await db
    .select({ id: pipelineStages.id })
    .from(pipelineStages)
    .where(eq(pipelineStages.kind, "open"))
    .orderBy(asc(pipelineStages.position))
    .limit(1);
  return stage?.id ?? null;
}

const baseSchema = z.object({
  fullName: z.string().trim().min(1, "Escribe el nombre.").max(120),
  phone: z.string().optional(),
  email: z.union([z.literal(""), z.email("Correo no válido.")]).optional(),
  notes: z.string().max(5000).optional(),
  birthDate: z.string().optional(),
});

/** "AAAA-MM-DD" real, entre 1900 y hoy. Vacío → null. */
export function parseBirthDate(value: string | undefined, today = new Date()): string | null {
  const v = value?.trim();
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  if (!m || !d || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new ContactError("Fecha de nacimiento no válida.");
  if (+m[1] < 1900 || v > today.toISOString().slice(0, 10)) throw new ContactError("La fecha de nacimiento no puede ser futura ni anterior a 1900.");
  return v;
}

export type ContactInput = z.input<typeof baseSchema> & {
  stageId?: string | null;
  customFields?: Record<string, unknown>;
  agentEnabled?: boolean;
};

function cleanBase(input: ContactInput) {
  const parsed = baseSchema.safeParse(input);
  if (!parsed.success) throw new ContactError(parsed.error.issues[0]?.message ?? "Datos no válidos.");
  let phone: string | null = null;
  if (parsed.data.phone?.trim()) {
    phone = normalizePhone(parsed.data.phone);
    if (!phone) throw new ContactError("Teléfono no válido: usa entre 7 y 15 dígitos con código de país.");
  }
  return {
    fullName: parsed.data.fullName,
    phone,
    email: parsed.data.email || null,
    notes: parsed.data.notes?.trim() || null,
    birthDate: parseBirthDate(parsed.data.birthDate),
  };
}

function isPhoneTaken(err: unknown): boolean {
  for (let e: unknown = err; e; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: string }).code === "23505") return true;
  }
  return false;
}

export async function createContact(
  db: Db,
  input: ContactInput & { source?: ContactSource },
  defs: CustomFieldDef[] = [],
) {
  const base = cleanBase(input);
  try {
    const [created] = await db
      .insert(contacts)
      .values({
        ...base,
        source: input.source ?? "manual",
        stageId: input.stageId ?? (await firstStageId(db)),
        customFields: parseCustomFields(defs, input.customFields ?? {}),
      })
      .returning();
    return created;
  } catch (err) {
    if (isPhoneTaken(err)) throw new ContactError("Ya existe un contacto con ese teléfono.");
    throw err;
  }
}

export async function updateContact(
  db: Db,
  id: string,
  input: ContactInput,
  defs: CustomFieldDef[] = [],
  actor = "system",
) {
  const base = cleanBase(input);
  const [current] = await db.select().from(contacts).where(eq(contacts.id, id));
  if (!current) throw new ContactError("El contacto no existe.");
  try {
    const [updated] = await db
      .update(contacts)
      .set({
        ...base,
        // Si quien llama no manda la fecha, se conserva la que había.
        birthDate: input.birthDate === undefined ? current.birthDate : base.birthDate,
        customFields: { ...current.customFields, ...parseCustomFields(defs, input.customFields ?? {}) },
        agentEnabled: input.agentEnabled ?? current.agentEnabled,
        updatedAt: new Date(),
      })
      .where(eq(contacts.id, id))
      .returning();
    if (input.stageId !== undefined && input.stageId !== current.stageId) {
      await changeStage(db, id, input.stageId, actor);
    }
    return updated;
  } catch (err) {
    if (isPhoneTaken(err)) throw new ContactError("Ya existe un contacto con ese teléfono.");
    throw err;
  }
}

/** Mueve el contacto de etapa y lo registra en su línea de tiempo. */
export async function changeStage(db: Db, contactId: string, stageId: string | null, actor = "system") {
  const [current] = await db.select({ stageId: contacts.stageId }).from(contacts).where(eq(contacts.id, contactId));
  if (!current) throw new ContactError("El contacto no existe.");
  if (current.stageId === stageId) return;

  const stages = await db.select().from(pipelineStages);
  const name = (id: string | null) => stages.find((s) => s.id === id)?.name ?? "sin etapa";
  if (stageId && !stages.some((s) => s.id === stageId)) throw new ContactError("Etapa no válida.");

  await db.update(contacts).set({ stageId, updatedAt: new Date() }).where(eq(contacts.id, contactId));
  await logActivity(db, {
    contactId,
    kind: "stage_change",
    body: `${name(current.stageId)} → ${name(stageId)}`,
    actor,
  });
}

/** Búsqueda por nombre, teléfono o correo (sin distinguir mayúsculas). */
export function contactSearch(q: string | undefined): SQL | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  const like = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const digits = term.replace(/\D/g, "");
  return or(
    ilike(contacts.fullName, like),
    ilike(contacts.email, like),
    digits.length >= 3 ? ilike(contacts.phone, `%${digits}%`) : undefined,
  );
}

export async function listContacts(db: Db, opts: { q?: string; stageId?: string; limit?: number; offset?: number } = {}) {
  const where = and(contactSearch(opts.q), opts.stageId ? eq(contacts.stageId, opts.stageId) : undefined);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select()
      .from(contacts)
      .where(where)
      .orderBy(sql`${contacts.updatedAt} desc`)
      .limit(opts.limit ?? 50)
      .offset(opts.offset ?? 0),
    db.select({ total: sql<number>`count(*)::int` }).from(contacts).where(where),
  ]);
  return { rows, total };
}
