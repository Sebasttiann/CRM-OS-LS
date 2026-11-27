/** Formatos de fecha y hora para la interfaz, siempre en la zona del negocio. */
import { formatMinutes, wallClock, type LocalDate } from "@/scheduling/time";

export function formatTime(instant: Date, timeZone: string): string {
  return formatMinutes(wallClock(timeZone, instant).minuteOfDay);
}

/** "lunes 2 de marzo" */
export function formatDayLabel(date: LocalDate): string {
  return new Intl.DateTimeFormat("es", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(date.year, date.month - 1, date.day)));
}

/** "lun 2 mar, 09:30" */
export function formatDateTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("es", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(instant);
}

/** Clave de día "2026-11-25" en la zona del negocio (para comparar días). */
export function dayKey(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(instant);
}

/** Hora de hoy ("11:59") o fecha corta ("18 nov") para la lista de conversaciones. */
export function formatListTime(instant: Date, timeZone: string, now: Date): string {
  if (dayKey(instant, timeZone) === dayKey(now, timeZone)) return formatTime(instant, timeZone);
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short", timeZone }).format(instant).replace(".", "");
}

/** Separador de día del chat: "Hoy", "Ayer" o "18 de noviembre". */
export function formatDayHeader(instant: Date, timeZone: string, now: Date): string {
  const key = dayKey(instant, timeZone);
  if (key === dayKey(now, timeZone)) return "Hoy";
  if (key === dayKey(new Date(now.getTime() - 24 * 3600 * 1000), timeZone)) return "Ayer";
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "long", timeZone }).format(instant);
}

/** "16 mar 2022" en la zona del negocio. */
export function formatDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric", timeZone }).format(instant).replace(".", "");
}

/** Fecha sin hora ("1990-03-16") → "16 mar 1990". */
export function formatPlainDate(value: string): string {
  const [y, m, d] = value.split("-").map(Number);
  return formatDate(new Date(Date.UTC(y, m - 1, d)), "UTC");
}

/** Años cumplidos a una fecha `today` ("AAAA-MM-DD", en la zona del negocio). */
export function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export function formatMoney(cents: number | null, currency: string): string {
  if (cents === null) return "";
  return new Intl.NumberFormat("es", { style: "currency", currency }).format(cents / 100);
}
