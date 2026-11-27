import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { applyNichePack } from "../src/niche/apply";
import { bundledNiches } from "../src/niche/packs";
import { appointments, contacts, resources, services, timeOff } from "../src/db/schema";
import {
  bookAppointment,
  findSlots,
  SchedulingError,
  setAppointmentStatus,
} from "../src/scheduling/availability";
import type { Db } from "../src/db/client";
import { createTestDb } from "./helpers";

// Lunes 2 de marzo de 2026 en Lima (UTC-5). "Ahora" es el domingo anterior.
const NOW = new Date("2026-03-01T12:00:00-05:00");
const MONDAY = new Date("2026-03-02T00:00:00-05:00");
const TUESDAY = new Date("2026-03-03T00:00:00-05:00");
const at = (hhmm: string) => new Date(`2026-03-02T${hhmm}:00-05:00`);

async function setup() {
  const { db } = await createTestDb();
  await applyNichePack(db, bundledNiches.dental, { businessName: "Clínica Test", timezone: "America/Lima" });
  const [resource] = await db.select().from(resources);
  const [cleaning] = await db.select().from(services).where(eq(services.name, "Limpieza dental"));
  const [contact] = await db.insert(contacts).values({ fullName: "Ana", phone: "+51911111111" }).returning();
  return { db, resource, cleaning, contact };
}

function expectCode(promise: Promise<unknown>, code: SchedulingError["code"]) {
  return expect(promise).rejects.toMatchObject({ code });
}

describe("agendar contra la base de datos", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  let db: Db;
  beforeEach(async () => {
    ctx = await setup();
    db = ctx.db;
  });

  const book = (startsAt: Date, extra: Partial<Parameters<typeof bookAppointment>[1]> = {}) =>
    bookAppointment(db, {
      contactId: ctx.contact.id,
      serviceId: ctx.cleaning.id,
      resourceId: ctx.resource.id,
      startsAt,
      source: "staff",
      now: NOW,
      ...extra,
    });

  it("calcula horarios con el horario del paquete dental", async () => {
    const slots = await findSlots(db, { serviceId: ctx.cleaning.id, from: MONDAY, to: TUESDAY, now: NOW });
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) expect(s.endsAt.getTime() - s.startsAt.getTime()).toBe(ctx.cleaning.durationMin * 60_000);
  });

  it("agenda un horario libre y luego ese horario deja de ofrecerse", async () => {
    const [first] = await findSlots(db, { serviceId: ctx.cleaning.id, from: MONDAY, to: TUESDAY, now: NOW });
    const created = await book(first.startsAt);
    expect(created.status).toBe("scheduled");
    expect(created.endsAt.getTime()).toBe(first.endsAt.getTime());

    const after = await findSlots(db, { serviceId: ctx.cleaning.id, from: MONDAY, to: TUESDAY, now: NOW });
    expect(after.some((s) => s.startsAt.getTime() === first.startsAt.getTime())).toBe(false);
    await expectCode(book(first.startsAt), "SLOT_UNAVAILABLE");
  });

  it("rechaza un horario fuera de la atención (sábado de madrugada)", async () => {
    await expectCode(book(new Date("2026-03-07T03:00:00-05:00")), "SLOT_UNAVAILABLE");
  });

  it("rechaza un horario dentro de un bloqueo", async () => {
    const [first] = await findSlots(db, { serviceId: ctx.cleaning.id, from: MONDAY, to: TUESDAY, now: NOW });
    await db.insert(timeOff).values({
      resourceId: null,
      startsAt: first.startsAt,
      endsAt: new Date(first.startsAt.getTime() + 60 * 60_000),
      reason: "Feriado",
    });
    await expectCode(book(first.startsAt), "SLOT_UNAVAILABLE");
  });

  it("cancelar libera el horario", async () => {
    const [first] = await findSlots(db, { serviceId: ctx.cleaning.id, from: MONDAY, to: TUESDAY, now: NOW });
    const created = await book(first.startsAt);
    await setAppointmentStatus(db, created.id, "cancelled", "El paciente avisó");
    const again = await book(first.startsAt);
    expect(again.id).not.toBe(created.id);
    const [cancelled] = await db.select().from(appointments).where(eq(appointments.id, created.id));
    expect(cancelled.cancelReason).toBe("El paciente avisó");
  });

  it("una cita cancelada no se puede reactivar", async () => {
    const [first] = await findSlots(db, { serviceId: ctx.cleaning.id, from: MONDAY, to: TUESDAY, now: NOW });
    const created = await book(first.startsAt);
    await setAppointmentStatus(db, created.id, "cancelled");
    await expectCode(setAppointmentStatus(db, created.id, "scheduled"), "NOT_ALLOWED");
  });

  it("si dos personas agendan a la vez, la base rechaza la segunda con un mensaje claro", async () => {
    // Simula la carrera: la primera cita entra "por detrás" del motor, justo antes que la segunda.
    const [first] = await findSlots(db, { serviceId: ctx.cleaning.id, from: MONDAY, to: TUESDAY, now: NOW });
    const created = await book(first.startsAt);
    await setAppointmentStatus(db, created.id, "no_show");
    const second = await book(first.startsAt); // libre otra vez: no_show no ocupa
    expect(second.id).toBeTruthy();
    // Volver a "agendada" la primera chocaría con la segunda.
    await expectCode(setAppointmentStatus(db, created.id, "scheduled"), "SLOT_TAKEN");
  });

  it("el aviso mínimo aplica al agente pero el personal puede saltárselo", async () => {
    const soonNow = at("09:05");
    const agentSlots = await findSlots(db, { serviceId: ctx.cleaning.id, from: MONDAY, to: TUESDAY, now: soonNow });
    const staffSlots = await findSlots(db, {
      serviceId: ctx.cleaning.id, from: MONDAY, to: TUESDAY, now: soonNow, ignoreNotice: true,
    });
    expect(staffSlots[0].startsAt.getTime()).toBeLessThan(agentSlots[0].startsAt.getTime());
    expect(staffSlots[0].startsAt.getTime()).toBeGreaterThanOrEqual(soonNow.getTime());
  });
});
