"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, gt, inArray, lt } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { appointments, availabilityRules, resources, resourceServices, services, timeOff } from "@/db/schema";
import type { FormState } from "@/lib/form-state";
import { requireAdmin } from "@/lib/session";
import { ACTIVE_STATUSES, getBusiness } from "@/scheduling/availability";
import { parseLocalDateTime, parseTime } from "@/scheduling/time";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no válida.");
const rulesSchema = z.array(
  z.object({ weekday: z.number().int().min(0).max(6), startTime: time, endTime: time }),
).max(42);

/** Reemplaza el horario semanal de un recurso. */
export async function saveHoursAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const resourceId = z.uuid().safeParse(formData.get("resourceId"));
  if (!resourceId.success) return { error: "Agenda no válida." };

  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("rules") ?? "[]"));
  } catch {
    return { error: "Datos no válidos." };
  }
  const parsed = rulesSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los horarios." };

  const rules = parsed.data;
  for (const r of rules) {
    if (parseTime(r.endTime) <= parseTime(r.startTime)) {
      return { error: "En cada tramo, la hora de cierre debe ser posterior a la de apertura." };
    }
  }
  for (let day = 0; day < 7; day++) {
    const ranges = rules.filter((r) => r.weekday === day).map((r) => [parseTime(r.startTime), parseTime(r.endTime)]).sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < ranges.length; i++) {
      if (ranges[i][0] < ranges[i - 1][1]) return { error: "Hay tramos que se superponen en un mismo día." };
    }
  }

  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.delete(availabilityRules).where(eq(availabilityRules.resourceId, resourceId.data));
    if (rules.length) {
      await tx.insert(availabilityRules).values(rules.map((r) => ({ ...r, resourceId: resourceId.data })));
    }
  });
  revalidatePath("/conocimiento/horario");
  return { ok: true };
}

const timeOffSchema = z.object({
  startsAt: z.string(),
  endsAt: z.string(),
  resourceId: z.string(),
  reason: z.string().trim().max(120).optional(),
});

export async function addTimeOffAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = timeOffSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Revisa los datos del bloqueo." };
  const db = getDb();
  const { timezone } = await getBusiness(db);

  const startsAt = parseLocalDateTime(timezone, parsed.data.startsAt);
  const endsAt = parseLocalDateTime(timezone, parsed.data.endsAt);
  if (!startsAt || !endsAt) return { error: "Elige fecha y hora de inicio y de fin." };
  if (endsAt <= startsAt) return { error: "El fin debe ser posterior al inicio." };

  const resourceId = parsed.data.resourceId === "all" ? null : parsed.data.resourceId;
  if (resourceId && !z.uuid().safeParse(resourceId).success) return { error: "Agenda no válida." };

  await db.insert(timeOff).values({ startsAt, endsAt, resourceId, reason: parsed.data.reason || null });

  // Las citas que ya existían en ese periodo NO se cancelan solas: se avisa.
  const [{ clashes }] = await db
    .select({ clashes: count() })
    .from(appointments)
    .where(
      and(
        inArray(appointments.status, [...ACTIVE_STATUSES]),
        lt(appointments.startsAt, endsAt),
        gt(appointments.endsAt, startsAt),
        resourceId ? eq(appointments.resourceId, resourceId) : undefined,
      ),
    );
  revalidatePath("/conocimiento/horario");
  revalidatePath("/agenda");
  return clashes > 0
    ? { ok: true, warning: `Bloqueo creado. Ojo: ya hay ${clashes} cita(s) en ese periodo; revísalas en la Agenda.` }
    : { ok: true };
}

export async function deleteTimeOffAction(formData: FormData) {
  await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  await getDb().delete(timeOff).where(eq(timeOff.id, id.data));
  revalidatePath("/conocimiento/horario");
  revalidatePath("/agenda");
}

const resourceSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Escribe un nombre (mínimo 2 letras).").max(80),
});

/** Crea o renombra una agenda (profesional, sala…). Las nuevas ofrecen todos los servicios. */
export async function saveResourceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = resourceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const db = getDb();

  if (parsed.data.id) {
    if (!z.uuid().safeParse(parsed.data.id).success) return { error: "Agenda no válida." };
    await db.update(resources).set({ name: parsed.data.name }).where(eq(resources.id, parsed.data.id));
  } else {
    await db.transaction(async (tx) => {
      const [created] = await tx.insert(resources).values({ name: parsed.data.name, kind: "person" }).returning();
      const all = await tx.select({ id: services.id }).from(services);
      if (all.length) {
        await tx.insert(resourceServices).values(all.map((s) => ({ resourceId: created.id, serviceId: s.id })));
      }
    });
  }
  revalidatePath("/conocimiento/horario");
  revalidatePath("/agenda");
  return { ok: true };
}
