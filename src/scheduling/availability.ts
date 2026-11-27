/**
 * Conecta el motor de horarios con la base de datos: carga horarios, citas y bloqueos,
 * calcula horarios libres y agenda citas. Lo usan el panel y el agente.
 */
import { and, asc, eq, gt, inArray, isNull, lt, or } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  appointments,
  availabilityRules,
  businessSettings,
  DEFAULT_BOOKING_POLICY,
  resourceServices,
  resources,
  services,
  timeOff,
  type AppointmentSource,
  type AppointmentStatus,
} from "@/db/schema";
import { logActivity } from "@/crm/activities";
import { computeSlots, type Slot } from "./engine";
import { formatMinutes, wallClock } from "./time";

const DAY = 24 * 60 * 60 * 1000;
export const ACTIVE_STATUSES = ["scheduled", "confirmed"] as const satisfies AppointmentStatus[];

export class SchedulingError extends Error {
  constructor(
    public code: "SLOT_TAKEN" | "SLOT_UNAVAILABLE" | "NOT_FOUND" | "NOT_ALLOWED",
    message: string,
  ) {
    super(message);
  }
}

export async function getBusiness(db: Db) {
  const [business] = await db.select().from(businessSettings).limit(1);
  if (!business) throw new SchedulingError("NOT_FOUND", "El negocio no está configurado.");
  return {
    ...business,
    policy: { ...DEFAULT_BOOKING_POLICY, ...business.bookingPolicy },
  };
}

export type FindSlotsOptions = {
  serviceId: string;
  from: Date;
  to: Date;
  now?: Date;
  resourceId?: string;
  /** Para el personal: puede agendar con menos anticipación que el aviso mínimo. */
  ignoreNotice?: boolean;
};

export async function findSlots(db: Db, options: FindSlotsOptions): Promise<Slot[]> {
  const business = await getBusiness(db);
  const [service] = await db.select().from(services).where(eq(services.id, options.serviceId));
  if (!service || !service.active) return [];

  const offering = await db
    .select({ id: resources.id })
    .from(resources)
    .innerJoin(resourceServices, eq(resourceServices.resourceId, resources.id))
    .where(
      and(
        eq(resourceServices.serviceId, service.id),
        eq(resources.active, true),
        options.resourceId ? eq(resources.id, options.resourceId) : undefined,
      ),
    )
    .orderBy(asc(resources.position), asc(resources.name));
  if (offering.length === 0) return [];
  const resourceIds = offering.map((r) => r.id);

  // Margen de un día a cada lado: los buffers y los turnos que cruzan medianoche.
  const rangeStart = new Date(options.from.getTime() - DAY);
  const rangeEnd = new Date(options.to.getTime() + DAY);

  const [rules, busy, blocks] = await Promise.all([
    db.select().from(availabilityRules).where(inArray(availabilityRules.resourceId, resourceIds)),
    db
      .select({
        resourceId: appointments.resourceId,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        bufferMin: services.bufferMin,
      })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(
        and(
          inArray(appointments.resourceId, resourceIds),
          inArray(appointments.status, [...ACTIVE_STATUSES]),
          lt(appointments.startsAt, rangeEnd),
          gt(appointments.endsAt, rangeStart),
        ),
      ),
    db
      .select()
      .from(timeOff)
      .where(
        and(
          or(isNull(timeOff.resourceId), inArray(timeOff.resourceId, resourceIds)),
          lt(timeOff.startsAt, rangeEnd),
          gt(timeOff.endsAt, rangeStart),
        ),
      ),
  ]);

  return computeSlots({
    timezone: business.timezone,
    policy: business.policy,
    now: options.now ?? new Date(),
    from: options.from,
    to: options.to,
    service: { id: service.id, durationMin: service.durationMin, bufferMin: service.bufferMin },
    resources: resourceIds.map((id) => ({
      id,
      rules: rules
        .filter((r) => r.resourceId === id)
        .map((r) => ({ weekday: r.weekday, startTime: r.startTime, endTime: r.endTime })),
    })),
    appointments: busy,
    timeOff: blocks.map((b) => ({ resourceId: b.resourceId, startsAt: b.startsAt, endsAt: b.endsAt })),
    ignoreNotice: options.ignoreNotice,
  });
}

/** ¿El error viene de la restricción `no_double_booking` (dos citas solapadas)? */
function isOverlapViolation(err: unknown): boolean {
  for (let e: unknown = err; e; e = (e as { cause?: unknown }).cause) {
    const code = (e as { code?: string }).code;
    const constraint = (e as { constraint_name?: string; constraint?: string });
    if (code === "23P01") return true;
    if (constraint.constraint_name === "no_double_booking" || constraint.constraint === "no_double_booking") {
      return true;
    }
    if (e instanceof Error && e.message.includes("no_double_booking")) return true;
  }
  return false;
}

/** "lun 2 mar, 09:30" en la zona del negocio (para la línea de tiempo). */
function when(timezone: string, instant: Date) {
  const w = wallClock(timezone, instant);
  return `${String(w.day).padStart(2, "0")}/${String(w.month).padStart(2, "0")}/${w.year} ${formatMinutes(w.minuteOfDay)}`;
}

export type BookInput = {
  contactId: string;
  serviceId: string;
  resourceId: string;
  startsAt: Date;
  source: AppointmentSource;
  createdBy?: string | null;
  notes?: string | null;
  now?: Date;
  ignoreNotice?: boolean;
};

/**
 * Agenda una cita SOLO si ese horario sale del motor (respeta horario, bloqueos, aviso y
 * ventana). La base de datos impide además el solapamiento si dos personas agendan a la vez.
 */
export async function bookAppointment(db: Db, input: BookInput) {
  const [service] = await db.select().from(services).where(eq(services.id, input.serviceId));
  if (!service) throw new SchedulingError("NOT_FOUND", "El servicio no existe.");

  const slots = await findSlots(db, {
    serviceId: input.serviceId,
    resourceId: input.resourceId,
    from: input.startsAt,
    to: new Date(input.startsAt.getTime() + 60_000),
    now: input.now,
    ignoreNotice: input.ignoreNotice,
  });
  const slot = slots.find((s) => s.startsAt.getTime() === input.startsAt.getTime());
  if (!slot) {
    throw new SchedulingError("SLOT_UNAVAILABLE", "Ese horario ya no está disponible. Elige otro.");
  }

  try {
    const [created] = await db
      .insert(appointments)
      .values({
        contactId: input.contactId,
        serviceId: input.serviceId,
        resourceId: input.resourceId,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        source: input.source,
        createdBy: input.createdBy ?? null,
        notes: input.notes?.trim() || null,
      })
      .returning();
    const { timezone } = await getBusiness(db);
    await logActivity(db, {
      contactId: input.contactId,
      kind: "appointment",
      body: `Cita agendada: ${service.name}, ${when(timezone, slot.startsAt)}`,
      actor: input.source === "agent" ? "agent" : (input.createdBy ?? "system"),
    });
    return created;
  } catch (err) {
    if (isOverlapViolation(err)) {
      throw new SchedulingError("SLOT_TAKEN", "Alguien acaba de tomar ese horario. Elige otro.");
    }
    throw err;
  }
}

const STATUS_CHANGES: Record<AppointmentStatus, AppointmentStatus[]> = {
  scheduled: ["confirmed", "cancelled", "completed", "no_show"],
  confirmed: ["scheduled", "cancelled", "completed", "no_show"],
  completed: ["scheduled", "no_show"],
  no_show: ["scheduled", "completed"],
  cancelled: [],
};

const STATUS_LOG: Partial<Record<AppointmentStatus, string>> = {
  confirmed: "Cita confirmada",
  cancelled: "Cita cancelada",
  completed: "Cita atendida",
  no_show: "No asistió a la cita",
};

/** Cambia el estado de una cita validando la transición. Reactivarla puede chocar con otra. */
export async function setAppointmentStatus(
  db: Db,
  id: string,
  status: AppointmentStatus,
  cancelReason?: string | null,
  actor = "system",
) {
  const [current] = await db.select().from(appointments).where(eq(appointments.id, id));
  if (!current) throw new SchedulingError("NOT_FOUND", "La cita no existe.");
  if (current.status === status) return current;
  if (!STATUS_CHANGES[current.status].includes(status)) {
    throw new SchedulingError("NOT_ALLOWED", "Ese cambio de estado no está permitido.");
  }
  try {
    const [updated] = await db
      .update(appointments)
      .set({
        status,
        cancelReason: status === "cancelled" ? cancelReason?.trim() || null : current.cancelReason,
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, id))
      .returning();
    const label = STATUS_LOG[status];
    if (label) {
      const { timezone } = await getBusiness(db);
      const reason = status === "cancelled" && cancelReason?.trim() ? ` (${cancelReason.trim()})` : "";
      await logActivity(db, {
        contactId: current.contactId,
        kind: "appointment",
        body: `${label}: ${when(timezone, current.startsAt)}${reason}`,
        actor,
      });
    }
    return updated;
  } catch (err) {
    if (isOverlapViolation(err)) {
      throw new SchedulingError("SLOT_TAKEN", "Ese horario ya lo ocupa otra cita.");
    }
    throw err;
  }
}
