/**
 * Motor de horarios: función pura (sin base de datos ni reloj), 100 % probada.
 * Ver docs/ESPECIFICACION.md, punto 4.
 *
 * Reglas:
 *  - El horario semanal está en hora local del negocio; se convierte a UTC día por día
 *    (así se respetan los cambios de horario de verano).
 *  - Un horario nuevo N choca con una cita A si se cruzan contando los buffers de ambos:
 *    N.inicio < A.fin + A.buffer  y  A.inicio < N.fin + N.buffer.
 *    Una cita que termina justo cuando empieza otra NO choca.
 *  - Los bloqueos (time_off) quitan cualquier horario que se cruce con ellos.
 *  - Se descarta lo anterior a ahora + aviso mínimo y lo posterior a la ventana de reserva.
 */
import type { BookingPolicy } from "@/db/schema";
import {
  addDays,
  compareDates,
  dateKey,
  localDateOf,
  localToInstant,
  parseTime,
  wallClock,
  weekdayOf,
} from "./time";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type WeeklyRule = { weekday: number; startTime: string; endTime: string };

export type EngineInput = {
  timezone: string;
  policy: BookingPolicy;
  now: Date;
  /** Rango de búsqueda (instantes). */
  from: Date;
  to: Date;
  service: { id: string; durationMin: number; bufferMin: number };
  /** Recursos que ofrecen el servicio, en orden de preferencia. */
  resources: { id: string; rules: WeeklyRule[] }[];
  /** Citas activas (agendadas o confirmadas), con el buffer de su servicio. */
  appointments: { resourceId: string; startsAt: Date; endsAt: Date; bufferMin: number }[];
  /** Bloqueos. `resourceId` nulo = todo el negocio. */
  timeOff: { resourceId: string | null; startsAt: Date; endsAt: Date }[];
  /** El personal puede agendar sin respetar el aviso mínimo (no la ventana ni los choques). */
  ignoreNotice?: boolean;
};

export type Slot = { resourceId: string; startsAt: Date; endsAt: Date };

export function computeSlots(input: EngineInput): Slot[] {
  const { timezone, policy, now, service } = input;
  const duration = service.durationMin * MINUTE;
  const buffer = service.bufferMin * MINUTE;
  const step = Math.max(5, policy.slot_step_min) * MINUTE;

  const notice = input.ignoreNotice ? 0 : policy.min_notice_hours * HOUR;
  const earliest = Math.max(input.from.getTime(), now.getTime() + notice);
  const latest = Math.min(input.to.getTime(), now.getTime() + policy.booking_window_days * DAY);
  if (earliest >= latest) return [];

  const firstDay = localDateOf(timezone, new Date(earliest));
  const lastDay = localDateOf(timezone, new Date(latest));
  const slots: Slot[] = [];

  for (const resource of input.resources) {
    const busy = input.appointments
      .filter((a) => a.resourceId === resource.id)
      .map((a) => ({ start: a.startsAt.getTime(), end: a.endsAt.getTime() + a.bufferMin * MINUTE }));
    const blocked = input.timeOff
      .filter((t) => t.resourceId === null || t.resourceId === resource.id)
      .map((t) => ({ start: t.startsAt.getTime(), end: t.endsAt.getTime() }));

    for (let day = firstDay; compareDates(day, lastDay) <= 0; day = addDays(day, 1)) {
      const weekday = weekdayOf(day);
      for (const rule of resource.rules) {
        if (rule.weekday !== weekday) continue;
        const open = parseTime(rule.startTime);
        const close = parseTime(rule.endTime);

        for (let minute = open; minute + service.durationMin <= close; minute += step / MINUTE) {
          const startDate = localToInstant(timezone, day, minute);
          if (!startDate) continue; // hora inexistente (salto de horario de verano)
          // El fin también se calcula en hora local: así un turno de 08:00 a 09:00 no
          // "dura" dos horas si justo hay un cambio de hora.
          const endLocal = localToInstant(timezone, day, minute + service.durationMin);
          const start = startDate.getTime();
          const end = endLocal ? endLocal.getTime() : start + duration;
          if (end - start !== duration) continue; // cruza un cambio de hora: se omite

          if (start < earliest || start >= latest) continue;
          if (busy.some((b) => start < b.end && b.start < end + buffer)) continue;
          if (blocked.some((b) => start < b.end && b.start < end)) continue;

          slots.push({ resourceId: resource.id, startsAt: startDate, endsAt: new Date(end) });
        }
      }
    }
  }

  const order = new Map(input.resources.map((r, i) => [r.id, i]));
  return slots.sort(
    (a, b) =>
      a.startsAt.getTime() - b.startsAt.getTime() ||
      (order.get(a.resourceId) ?? 0) - (order.get(b.resourceId) ?? 0),
  );
}

/** Un horario por hora de inicio (el primer recurso libre, según el orden de preferencia). */
export function uniqueStarts(slots: Slot[]): Slot[] {
  const seen = new Set<number>();
  return slots.filter((s) => {
    const t = s.startsAt.getTime();
    if (seen.has(t)) return false;
    seen.add(t);
    return true;
  });
}

/**
 * Pocos horarios variados (distintos días y mañana/tarde) en vez de los primeros N seguidos.
 * Es lo que el agente ofrece por WhatsApp. El resultado sale en orden cronológico.
 */
export function pickVaried(slots: Slot[], timezone: string, max = 6): Slot[] {
  const groups = new Map<string, Slot[]>();
  for (const slot of uniqueStarts(slots)) {
    const w = wallClock(timezone, slot.startsAt);
    const key = `${dateKey(w)}|${w.hour < 13 ? "am" : "pm"}`;
    const list = groups.get(key) ?? [];
    list.push(slot);
    groups.set(key, list);
  }
  // Dentro de cada grupo, se toma primero el inicio, luego la mitad, luego los cuartos…
  const queues = [...groups.values()].map((list) => spreadOrder(list.length).map((i) => list[i]));
  const picked: Slot[] = [];
  for (let round = 0; picked.length < max; round++) {
    const batch = queues.map((q) => q[round]).filter(Boolean);
    if (batch.length === 0) break;
    picked.push(...batch.slice(0, max - picked.length));
  }
  return picked.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/** Índices 0..n-1 en orden "repartido": 0, n/2, n/4, 3n/4, … y luego el resto. */
function spreadOrder(n: number): number[] {
  const order: number[] = [];
  const seen = new Set<number>();
  const add = (i: number) => {
    if (i >= 0 && i < n && !seen.has(i)) {
      seen.add(i);
      order.push(i);
    }
  };
  add(0);
  for (let parts = 2; parts <= n; parts *= 2) {
    for (let k = 1; k < parts; k += 2) add(Math.floor((k * n) / parts));
  }
  for (let i = 0; i < n; i++) add(i);
  return order;
}
