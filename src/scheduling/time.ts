/**
 * Utilidades de zona horaria sin dependencias (solo Intl). Nunca usan la hora local del
 * servidor: todo se calcula en la zona del negocio, así da igual dónde corra la app.
 */

export type LocalDate = { year: number; month: number; day: number };

const MINUTE = 60_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Fecha y hora "de pared" en la zona indicada. */
export function wallClock(timeZone: string, instant: Date) {
  const out: Record<string, number> = {};
  for (const part of formatter(timeZone).formatToParts(instant)) {
    if (part.type !== "literal") out[part.type] = Number(part.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour,
    minute: out.minute,
    second: out.second,
    /** Minutos desde la medianoche local. */
    minuteOfDay: out.hour * 60 + out.minute,
  };
}

/** Diferencia (en minutos) entre la hora local de la zona y UTC en ese instante. */
export function offsetMinutes(timeZone: string, instant: Date): number {
  const w = wallClock(timeZone, instant);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / MINUTE);
}

/**
 * Convierte una hora local (día + minutos desde medianoche) a un instante UTC.
 * Devuelve `null` si esa hora no existe (salto de horario de verano).
 * Si existe dos veces (cambio a horario de invierno), devuelve la primera.
 */
export function localToInstant(timeZone: string, date: LocalDate, minuteOfDay: number): Date | null {
  const naive = Date.UTC(date.year, date.month - 1, date.day, 0, minuteOfDay);
  const target = new Date(naive);
  // Los desfases posibles ese día son el de antes y el de después de un eventual cambio de hora.
  const offsets = new Set([
    offsetMinutes(timeZone, new Date(naive - 36 * 60 * MINUTE)),
    offsetMinutes(timeZone, new Date(naive + 36 * 60 * MINUTE)),
  ]);
  const valid: number[] = [];
  for (const offset of offsets) {
    const ts = naive - offset * MINUTE;
    const w = wallClock(timeZone, new Date(ts));
    if (
      w.year === target.getUTCFullYear() &&
      w.month === target.getUTCMonth() + 1 &&
      w.day === target.getUTCDate() &&
      w.minuteOfDay === target.getUTCHours() * 60 + target.getUTCMinutes()
    ) {
      valid.push(ts);
    }
  }
  return valid.length ? new Date(Math.min(...valid)) : null;
}

export function localDateOf(timeZone: string, instant: Date): LocalDate {
  const w = wallClock(timeZone, instant);
  return { year: w.year, month: w.month, day: w.day };
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** 0 = domingo … 6 = sábado (igual que `availability_rules.weekday`). */
export function weekdayOf(date: LocalDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

export function compareDates(a: LocalDate, b: LocalDate): number {
  return Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day);
}

export function dateKey(date: LocalDate): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
}

export function parseDateKey(key: string): LocalDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const date = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  const check = addDays(date, 0);
  return dateKey(check) === key ? date : null;
}

/** "09:30" o "09:30:00" → 570. */
export function parseTime(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export function formatMinutes(minuteOfDay: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minuteOfDay / 60))}:${pad(minuteOfDay % 60)}`;
}

/** Inicio del día local como instante (si la medianoche no existe por el cambio de hora, la 01:00). */
export function startOfLocalDay(timeZone: string, date: LocalDate): Date {
  return (
    localToInstant(timeZone, date, 0) ??
    localToInstant(timeZone, date, 60) ??
    new Date(Date.UTC(date.year, date.month - 1, date.day))
  );
}

/** Lunes de la semana que contiene `date`. */
export function startOfWeek(date: LocalDate): LocalDate {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/** "2026-03-02T09:30" (valor de <input type="datetime-local">) en la zona del negocio → instante. */
export function parseLocalDateTime(timeZone: string, value: string): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const date = parseDateKey(m[1]);
  if (!date) return null;
  return localToInstant(timeZone, date, Number(m[2]) * 60 + Number(m[3]));
}
