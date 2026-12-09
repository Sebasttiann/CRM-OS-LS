import Link from "next/link";
import { connection } from "next/server";
import { and, asc, eq, gt, isNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { appointments, availabilityRules, contacts, resources, services, timeOff } from "@/db/schema";
import { APPOINTMENT_CARD, AppointmentBadge } from "@/components/appointment-status";
import { ButtonLink, Card, cx } from "@/components/ui";
import { formatTime } from "@/lib/format";
import { initialsOf } from "@/lib/initials";
import { requireStaff } from "@/lib/session";
import { terminologyOf } from "@/lib/terminology";
import { getBusiness } from "@/scheduling/availability";
import {
  addDays,
  dateKey,
  formatMinutes,
  localDateOf,
  parseDateKey,
  parseTime,
  startOfLocalDay,
  startOfWeek,
  wallClock,
  weekdayOf,
  type LocalDate,
} from "@/scheduling/time";
import { StatusActions } from "./status-actions";
import { WeekScroll } from "./week-scroll";

export const metadata = { title: "Agenda" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

const HOUR_PX = 64;
const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

type Placed<T> = T & { top: number; height: number; lane: number; lanes: number };

/** Reparte en carriles las citas que se solapan (varias agendas a la misma hora). */
function placeInLanes<T extends { start: number; end: number }>(items: T[], startMin: number): Placed<T>[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Placed<T>[] = [];
  let cluster: Placed<T>[] = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];
  const close = () => {
    const lanes = Math.max(1, laneEnds.length);
    for (const p of cluster) p.lanes = lanes;
    cluster = [];
    laneEnds = [];
  };
  for (const it of sorted) {
    if (it.start >= clusterEnd) close();
    let lane = laneEnds.findIndex((end) => end <= it.start);
    if (lane === -1) lane = laneEnds.push(it.end) - 1;
    else laneEnds[lane] = it.end;
    const placed = {
      ...it,
      top: ((it.start - startMin) / 60) * HOUR_PX,
      height: Math.max(((it.end - it.start) / 60) * HOUR_PX, 26),
      lane,
      lanes: 1,
    };
    cluster.push(placed);
    out.push(placed);
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  close();
  return out;
}

/** Minutos del día local, recortados al día `day` (para citas o bloqueos que cruzan la medianoche). */
function minutesWithin(tz: string, instant: Date, dayStart: number, dayEnd: number, isEnd: boolean) {
  if (instant.getTime() <= dayStart) return 0;
  if (instant.getTime() >= dayEnd) return 24 * 60;
  const m = wallClock(tz, instant).minuteOfDay;
  return isEnd && m === 0 ? 24 * 60 : m;
}

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  await connection();
  await requireStaff();
  const db = getDb();
  const business = await getBusiness(db);
  const tz = business.timezone;
  const words = terminologyOf(business.nichePack);
  const appt = words.appointment.toLowerCase();

  const params = await searchParams;
  const now = new Date(); // página dinámica (connection())
  const today = localDateOf(tz, now);
  const requested = typeof params.semana === "string" ? parseDateKey(params.semana) : null;
  const monday = startOfWeek(requested ?? today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const weekStart = startOfLocalDay(tz, monday);
  const weekEnd = startOfLocalDay(tz, addDays(monday, 7));
  const weekKey = dateKey(monday);
  const selectedId = typeof params.cita === "string" ? params.cita : null;

  const [rows, blocks, rules, agendas] = await Promise.all([
    db
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
        notes: appointments.notes,
        contactId: contacts.id,
        contactName: contacts.fullName,
        contactPhone: contacts.phone,
        serviceName: services.name,
        resourceId: resources.id,
        resourceName: resources.name,
        resourceColor: resources.color,
      })
      .from(appointments)
      .innerJoin(contacts, eq(contacts.id, appointments.contactId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(resources, eq(resources.id, appointments.resourceId))
      .where(and(gt(appointments.endsAt, weekStart), lt(appointments.startsAt, weekEnd)))
      .orderBy(asc(appointments.startsAt)),
    db
      .select({ startsAt: timeOff.startsAt, endsAt: timeOff.endsAt, reason: timeOff.reason, resourceName: resources.name })
      .from(timeOff)
      .leftJoin(resources, eq(resources.id, timeOff.resourceId))
      .where(and(gt(timeOff.endsAt, weekStart), lt(timeOff.startsAt, weekEnd), or(isNull(timeOff.resourceId), eq(resources.active, true)))),
    db
      .select({ startTime: availabilityRules.startTime, endTime: availabilityRules.endTime })
      .from(availabilityRules)
      .innerJoin(resources, eq(resources.id, availabilityRules.resourceId))
      .where(eq(resources.active, true)),
    db
      .select({ id: resources.id, name: resources.name, color: resources.color })
      .from(resources)
      .where(eq(resources.active, true))
      .orderBy(asc(resources.position), asc(resources.name)),
  ]);

  const multipleResources = agendas.length > 1;
  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const activeCount = rows.filter((r) => r.status === "scheduled" || r.status === "confirmed").length;

  // Rango de horas visible: el horario del negocio, ampliado si hay citas fuera de él.
  const dayBounds = days.map((d) => ({ start: startOfLocalDay(tz, d).getTime(), end: startOfLocalDay(tz, addDays(d, 1)).getTime() }));
  let minMin = rules.length ? Math.min(...rules.map((r) => parseTime(r.startTime))) : 8 * 60;
  let maxMin = rules.length ? Math.max(...rules.map((r) => parseTime(r.endTime))) : 19 * 60;
  rows.forEach((r) => {
    const i = days.findIndex((_, j) => r.startsAt.getTime() < dayBounds[j].end && r.endsAt.getTime() > dayBounds[j].start);
    if (i < 0) return;
    minMin = Math.min(minMin, minutesWithin(tz, r.startsAt, dayBounds[i].start, dayBounds[i].end, false));
    maxMin = Math.max(maxMin, minutesWithin(tz, r.endsAt, dayBounds[i].start, dayBounds[i].end, true));
  });
  const startMin = Math.floor(minMin / 60) * 60;
  const endMin = Math.min(24 * 60, Math.ceil(maxMin / 60) * 60);
  const hours = Array.from({ length: (endMin - startMin) / 60 }, (_, i) => startMin + i * 60);
  const gridHeight = hours.length * HOUR_PX;

  const nowMin = wallClock(tz, now).minuteOfDay;
  const todayKey = dateKey(today);
  const weekHref = (d: LocalDate) => `/agenda?semana=${dateKey(startOfWeek(d))}`;
  const cardHref = (id: string) => `/agenda?semana=${weekKey}&cita=${id}`;

  const firstMonth = MONTHS[monday.month - 1];
  const lastDay = days[6];
  const rangeLabel =
    monday.month === lastDay.month
      ? `${monday.day} – ${lastDay.day} de ${firstMonth} ${monday.year}`
      : `${monday.day} de ${firstMonth} – ${lastDay.day} de ${MONTHS[lastDay.month - 1]} ${lastDay.year}`;

  // Minicalendario del mes de la semana mostrada (semanas de lunes a domingo).
  const monthFirst: LocalDate = { year: monday.month === lastDay.month ? monday.year : lastDay.year, month: monday.month === lastDay.month ? monday.month : lastDay.month, day: 1 };
  const gridStart = startOfWeek(monthFirst);
  const monthWeeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(gridStart, w * 7 + d))).filter(
    (week, i) => i < 5 || week[0].month === monthFirst.month,
  );
  const prevMonth = addDays(monthFirst, -1);
  const nextMonth = addDays(monthFirst, 32);
  const weekKeys = new Set(days.map(dateKey));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.7rem]">Agenda</h1>
          <p className="text-sm text-muted">
            {rangeLabel} · {activeCount} {activeCount === 1 ? `${appt} activa` : `${appt}s activas`}
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <div className="flex items-center rounded-xl border border-line bg-surface shadow-soft">
            <Link href={weekHref(addDays(monday, -7))} aria-label="Semana anterior" className="press grid size-9 place-items-center rounded-l-xl hover:bg-surface-2">‹</Link>
            <Link href="/agenda" className="press border-x border-line px-3 py-2 font-medium hover:bg-surface-2">Hoy</Link>
            <Link href={weekHref(addDays(monday, 7))} aria-label="Semana siguiente" className="press grid size-9 place-items-center rounded-r-xl hover:bg-surface-2">›</Link>
          </div>
          <ButtonLink href="/agenda/nueva">+ Nueva {appt}</ButtonLink>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
        {/* Cuadrícula semanal */}
        <Card className="overflow-hidden p-0">
          <WeekScroll weekKey={weekKey}>
            <div className="min-w-[48rem]">
              {/* Cabecera de días */}
              <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b border-line">
                <div data-hours className="sticky left-0 z-20 grid place-items-center bg-surface text-muted" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                </div>
                {days.map((d, i) => {
                  const isToday = dateKey(d) === todayKey;
                  return (
                    <Link
                      key={i}
                      data-today={isToday ? "" : undefined}
                      href={`/agenda/nueva?fecha=${dateKey(d)}`}
                      title={`Nueva ${appt} este día`}
                      className={cx("border-l border-line py-3 text-center transition-colors hover:bg-surface-2", isToday && "bg-brand/5")}
                    >
                      <span className={cx("block text-lg font-semibold leading-tight", isToday && "text-brand-ink")}>{d.day}</span>
                      <span className={cx("block text-xs", isToday ? "font-medium text-brand-ink" : "text-muted")}>{WEEKDAYS[i]}</span>
                    </Link>
                  );
                })}
              </div>

              {/* Cuerpo */}
              <div className="relative grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]" style={{ height: gridHeight }}>
                {/* Horas */}
                <div className="sticky left-0 z-20 bg-surface">
                  {hours.map((h, i) => (
                    <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-muted" style={{ top: i * HOUR_PX }}>
                      {i === 0 ? "" : formatMinutes(h)}
                    </span>
                  ))}
                </div>

                {days.map((d, i) => {
                  const key = dateKey(d);
                  const isToday = key === todayKey;
                  const { start: dayStart, end: dayEnd } = dayBounds[i];
                  const dayItems = rows
                    .filter((r) => r.startsAt.getTime() < dayEnd && r.endsAt.getTime() > dayStart)
                    .map((r) => ({ ...r, start: minutesWithin(tz, r.startsAt, dayStart, dayEnd, false), end: minutesWithin(tz, r.endsAt, dayStart, dayEnd, true) }));
                  const dayBlocks = blocks.filter((b) => b.startsAt.getTime() < dayEnd && b.endsAt.getTime() > dayStart);
                  return (
                    <div key={key} className={cx("relative border-l border-line", isToday && "bg-brand/5")}>
                      {/* Líneas de hora */}
                      {hours.map((h, j) => (
                        <div key={h} className="absolute inset-x-0 border-t border-line/70" style={{ top: j * HOUR_PX }} aria-hidden="true" />
                      ))}

                      {/* Bloqueos */}
                      {dayBlocks.map((b, j) => {
                        const s = Math.max(minutesWithin(tz, b.startsAt, dayStart, dayEnd, false), startMin);
                        const e = Math.min(minutesWithin(tz, b.endsAt, dayStart, dayEnd, true), endMin);
                        if (e <= s) return null;
                        return (
                          <div
                            key={`b${j}`}
                            title={`Bloqueado${b.reason ? `: ${b.reason}` : ""} · ${b.resourceName ?? "todo el negocio"}`}
                            className="absolute inset-x-0 overflow-hidden bg-[repeating-linear-gradient(135deg,var(--color-line)_0_6px,transparent_6px_12px)] px-1.5 py-1 text-[11px] text-muted"
                            style={{ top: ((s - startMin) / 60) * HOUR_PX, height: ((e - s) / 60) * HOUR_PX }}
                          >
                            <span className="rounded bg-surface px-1">{b.reason ?? "Bloqueado"}</span>
                          </div>
                        );
                      })}

                      {/* Citas */}
                      {placeInLanes(dayItems, startMin).map((a, j) => {
                        const short = a.height < 52;
                        return (
                          <Link
                            key={a.id}
                            href={cardHref(a.id)}
                            scroll={false}
                            aria-current={a.id === selectedId ? "true" : undefined}
                            className={cx(
                              "animate-enter absolute overflow-hidden rounded-lg border-t-[3px] px-2 py-1 text-xs shadow-soft transition-[background-color,box-shadow] hover:shadow-lift",
                              APPOINTMENT_CARD[a.status],
                              a.id === selectedId && "ring-2 ring-brand",
                            )}
                            style={{
                              "--i": j,
                              top: a.top + 1,
                              height: a.height - 2,
                              left: `calc(${(a.lane / a.lanes) * 100}% + 3px)`,
                              width: `calc(${100 / a.lanes}% - 6px)`,
                            } as React.CSSProperties}
                          >
                            <span className="block truncate font-semibold">{a.serviceName}</span>
                            <span className={cx("block truncate", short && "hidden")}>
                              {formatTime(a.startsAt, tz)}–{formatTime(a.endsAt, tz)}
                            </span>
                            {a.height >= 76 ? (
                              <span className="mt-1.5 flex items-center gap-1.5">
                                <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full bg-surface text-[9px] font-semibold text-brand-ink ring-1 ring-line">
                                  {initialsOf(a.contactName ?? "?")}
                                </span>
                                <span className="truncate">{a.contactName ?? "Sin nombre"}</span>
                              </span>
                            ) : (
                              <span className="sr-only">{a.contactName}</span>
                            )}
                          </Link>
                        );
                      })}

                      {/* Ahora */}
                      {isToday && nowMin >= startMin && nowMin <= endMin ? (
                        <div className="pointer-events-none absolute inset-x-0 z-10" style={{ top: ((nowMin - startMin) / 60) * HOUR_PX }} aria-label={`Ahora, ${formatTime(now, tz)}`}>
                          <div className="absolute -left-1 -top-1 size-2 rounded-full bg-brand" />
                          <div className="border-t-2 border-brand" />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </WeekScroll>
          {rows.length === 0 ? <p className="border-t border-line p-4 text-center text-sm text-muted">Sin {appt}s esta semana.</p> : null}
        </Card>

        {/* Panel lateral */}
        <aside className="space-y-5">
          {selected ? (
            <Card className="animate-enter space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Detalle de la {appt}</p>
                  <p className="mt-1 font-semibold">{selected.serviceName}</p>
                </div>
                <Link href={`/agenda?semana=${weekKey}`} scroll={false} aria-label="Cerrar detalle" className="press grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2">✕</Link>
              </div>
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-muted">Cuándo</dt><dd className="text-right">{WEEKDAYS[(weekdayOf(localDateOf(tz, selected.startsAt)) + 6) % 7]} {localDateOf(tz, selected.startsAt).day} · {formatTime(selected.startsAt, tz)}–{formatTime(selected.endsAt, tz)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">{words.contact}</dt><dd className="text-right"><Link href={`/contactos/${selected.contactId}`} className="font-medium hover:underline">{selected.contactName ?? "Sin nombre"}</Link></dd></div>
                {selected.contactPhone ? <div className="flex justify-between gap-3"><dt className="text-muted">Teléfono</dt><dd className="tabular-nums">{selected.contactPhone}</dd></div> : null}
                {multipleResources ? <div className="flex justify-between gap-3"><dt className="text-muted">Agenda</dt><dd>{selected.resourceName}</dd></div> : null}
                <div className="flex items-center justify-between gap-3"><dt className="text-muted">Estado</dt><dd><AppointmentBadge status={selected.status} /></dd></div>
              </dl>
              {selected.notes ? <p className="rounded-lg bg-surface-2 p-2.5 text-xs">{selected.notes}</p> : null}
              <StatusActions id={selected.id} status={selected.status} />
            </Card>
          ) : null}

          {/* Minicalendario */}
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="font-semibold first-letter:uppercase">{MONTHS[monthFirst.month - 1]} {monthFirst.year}</p>
              <div className="flex gap-1">
                <Link href={weekHref(prevMonth)} aria-label="Mes anterior" className="press grid size-7 place-items-center rounded-lg bg-surface-2 text-muted hover:text-foreground">‹</Link>
                <Link href={weekHref(nextMonth)} aria-label="Mes siguiente" className="press grid size-7 place-items-center rounded-lg bg-surface-2 text-muted hover:text-foreground">›</Link>
              </div>
            </div>
            <table className="w-full text-center text-xs">
              <thead>
                <tr className="text-muted">
                  {WEEKDAYS.map((w) => (
                    <th key={w} scope="col" className="pb-2 font-normal">{w.slice(0, 2)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monthWeeks.map((week, w) => {
                  const inWeek = weekKeys.has(dateKey(week[0]));
                  return (
                    <tr key={w}>
                      {week.map((d, i) => {
                        const isToday = dateKey(d) === todayKey;
                        return (
                          <td key={i} className={cx("p-0", inWeek && "bg-brand/10", inWeek && i === 0 && "rounded-l-lg", inWeek && i === 6 && "rounded-r-lg")}>
                            <Link
                              href={weekHref(d)}
                              className={cx(
                                "mx-auto my-0.5 grid size-7 place-items-center rounded-lg tabular-nums transition-colors hover:bg-surface-2",
                                d.month !== monthFirst.month && "text-muted/60",
                                isToday && "bg-brand font-semibold text-brand-fg hover:bg-brand",
                              )}
                            >
                              {d.day}
                            </Link>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          {/* Agendas */}
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="font-semibold">Agendas</p>
              <Link href="/conocimiento/horario" className="text-xs text-muted hover:text-foreground hover:underline">Gestionar</Link>
            </div>
            {agendas.length === 0 ? (
              <p className="text-sm text-muted">Todavía no hay agendas.</p>
            ) : (
              <ul className="space-y-2.5">
                {agendas.map((r) => {
                  const count = rows.filter((a) => a.resourceId === r.id && (a.status === "scheduled" || a.status === "confirmed")).length;
                  return (
                    <li key={r.id} className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/15 text-xs font-semibold text-brand-ink"
                        style={r.color ? { backgroundColor: `${r.color}26`, color: r.color } : undefined}
                      >
                        {initialsOf(r.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.name}</span>
                        <span className="block text-xs text-muted">{count} {count === 1 ? `${appt} esta semana` : `${appt}s esta semana`}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
