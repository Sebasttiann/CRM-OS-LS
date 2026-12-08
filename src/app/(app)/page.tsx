import Link from "next/link";
import { connection } from "next/server";
import type { CSSProperties } from "react";
import { and, asc, count, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { agentRuns, appointments, contacts, conversations, services } from "@/db/schema";
import { AnimatedNumber } from "@/components/animated-number";
import { Icon } from "@/components/app-nav";
import { AppointmentBadge } from "@/components/appointment-status";
import { ButtonLink, Card, EmptyState } from "@/components/ui";
import { formatTime } from "@/lib/format";
import { getNicheContext } from "@/lib/niche-context";
import { requireStaff } from "@/lib/session";
import { ACTIVE_STATUSES } from "@/scheduling/availability";
import { addDays, dateKey, localDateOf, startOfLocalDay, startOfWeek, wallClock, weekdayOf } from "@/scheduling/time";

export const metadata = { title: "Inicio · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

const DAYS_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const CHART_DAYS = 14;
/** Retraso escalonado de la animación de entrada (ver .animate-enter en globals.css). */
const stagger = (i: number) => ({ "--i": i }) as CSSProperties;

function greeting(hour: number) {
  if (hour < 12) return "Buenos días";
  if (hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

export default async function HomePage() {
  await connection();
  const me = await requireStaff(); // cada página comprueba la sesión: no se confía solo en el layout
  const db = getDb();
  const { business, words } = await getNicheContext(db);
  const tz = business.timezone;
  const now = new Date();
  const today = localDateOf(tz, now);
  const dayStart = startOfLocalDay(tz, today);
  const dayEnd = startOfLocalDay(tz, addDays(today, 1));
  const chartEnd = startOfLocalDay(tz, addDays(today, CHART_DAYS));
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const active = inArray(appointments.status, [...ACTIVE_STATUSES]);

  const [todayRows, unreadRows, [{ needsHuman }], [{ total, recent }], chartRows, upcoming, runs] = await Promise.all([
    db
      .select({ status: appointments.status })
      .from(appointments)
      .where(and(gte(appointments.startsAt, dayStart), lt(appointments.startsAt, dayEnd), active)),
    db.select({ unread: conversations.unreadCount }).from(conversations).where(gt(conversations.unreadCount, 0)),
    db.select({ needsHuman: count() }).from(contacts).where(eq(contacts.needsHuman, true)),
    db
      .select({
        total: count(),
        recent: sql<number>`(count(*) filter (where ${contacts.createdAt} >= ${weekAgo.toISOString()}::timestamptz))::int`,
      })
      .from(contacts),
    db
      .select({ startsAt: appointments.startsAt })
      .from(appointments)
      .where(and(gte(appointments.startsAt, dayStart), lt(appointments.startsAt, chartEnd), active)),
    db
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        status: appointments.status,
        contactId: contacts.id,
        contactName: contacts.fullName,
        service: services.name,
      })
      .from(appointments)
      .innerJoin(contacts, eq(contacts.id, appointments.contactId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(and(gt(appointments.startsAt, now), active))
      .orderBy(asc(appointments.startsAt))
      .limit(5),
    db.select({ outcome: agentRuns.outcome, cost: agentRuns.costCents }).from(agentRuns).where(gte(agentRuns.createdAt, dayStart)),
  ]);

  const unread = unreadRows.reduce((s, r) => s + r.unread, 0);
  const confirmedToday = todayRows.filter((r) => r.status === "confirmed").length;
  const replied = runs.filter((r) => r.outcome === "replied").length;
  const handoffs = runs.filter((r) => r.outcome === "handoff").length;
  const spent = runs.reduce((s, r) => s + Number(r.cost), 0) / 100;

  // Citas por día (próximos 14 días).
  const perDay = new Map<string, number>();
  for (const r of chartRows) {
    const k = dateKey(localDateOf(tz, r.startsAt));
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const chart = Array.from({ length: CHART_DAYS }, (_, i) => {
    const d = addDays(today, i);
    return { key: dateKey(d), day: d.day, weekday: DAYS_SHORT[weekdayOf(d)], n: perDay.get(dateKey(d)) ?? 0, isToday: i === 0 };
  });
  const max = Math.max(4, ...chart.map((c) => c.n));
  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(today), i));
  const firstName = me.name.split(" ")[0];
  const monthLabel = new Intl.DateTimeFormat("es", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(today.year, today.month - 1, today.day)),
  );
  const apptWord = words.appointment.toLowerCase();

  const stats = [
    { label: `${words.appointment}s hoy`, value: todayRows.length, note: `${confirmedToday} confirmada${confirmedToday === 1 ? "" : "s"}`, icon: "/agenda", href: "/agenda" },
    { label: "Mensajes sin leer", value: unread, note: `en ${unreadRows.length} conversación${unreadRows.length === 1 ? "" : "es"}`, icon: "/bandeja", href: "/bandeja?filtro=sin-leer" },
    { label: "Requieren atención", value: needsHuman, note: needsHuman ? "derivados por el agente" : "todo en orden", icon: "alert", href: "/contactos" },
    { label: words.contacts, value: total, note: `+${recent} esta semana`, icon: "/contactos", href: "/contactos" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {greeting(wallClock(tz, now).hour)}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-muted">Esto es lo que pasa hoy en {business.name}.</p>
        </div>
        <div className="flex gap-2">
          <ButtonLink variant="secondary" href="/simulador">Probar el agente</ButtonLink>
          <ButtonLink href="/agenda/nueva">
            <Icon name="plus" size={16} /> Nueva {apptWord}
          </ButtonLink>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {stats.map((s, i) => (
          <Link
            key={s.label}
            href={s.href}
            className="lift animate-enter rounded-2xl border border-line bg-surface p-4 shadow-soft sm:p-5"
            style={stagger(i + 1)}
          >
            <div className="flex items-start justify-between gap-2">
              <dt className="text-sm text-muted">{s.label}</dt>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/15 text-brand-ink">
                <Icon name={s.icon} size={18} />
              </span>
            </div>
            <dd className="mt-2 text-3xl font-semibold tracking-tight">
              <AnimatedNumber value={s.value} />
            </dd>
            <p className="mt-1 text-xs text-muted">{s.note}</p>
          </Link>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="animate-enter min-w-0" style={stagger(5)}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{words.appointment}s · próximos 14 días</h2>
            <Link href="/agenda" className="text-sm text-muted hover:text-foreground">Ver agenda →</Link>
          </div>
          <div
            className="mt-8 flex h-52 items-end gap-1.5 sm:gap-2"
            role="img"
            aria-label={`${words.appointment}s por día: ${chart.map((c) => `${c.weekday} ${c.day}: ${c.n}`).join(", ")}`}
          >
            {chart.map((c, i) => (
              <div key={c.key} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                <span className="pointer-events-none absolute -top-1 z-10 -translate-y-full whitespace-nowrap rounded-lg bg-foreground px-2 py-1 text-xs font-medium text-canvas opacity-0 shadow-lift transition duration-200 group-hover:-translate-y-[115%] group-hover:opacity-100">
                  {c.n} {c.n === 1 ? apptWord : `${apptWord}s`}
                </span>
                <div className="relative w-full max-w-9 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className={`animate-grow absolute inset-x-0 bottom-0 rounded-full transition-[filter] duration-200 group-hover:brightness-110 ${c.isToday ? "bg-brand" : "bg-brand/55"}`}
                    style={{ height: `${Math.max(c.n ? 8 : 0, (c.n / max) * 100)}%`, ...stagger(i) }}
                  />
                </div>
                <span className={`text-center text-[10px] leading-tight sm:text-[11px] ${c.isToday ? "font-semibold" : "text-muted"}`}>
                  {c.weekday}
                  <br />
                  {c.day}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="animate-enter min-w-0 space-y-4" style={stagger(6)}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold first-letter:uppercase">{monthLabel}</h2>
            <span className="text-xs text-muted">Esta semana</span>
          </div>
          <ol className="grid grid-cols-7 gap-1 text-center">
            {week.map((d) => {
              const isToday = dateKey(d) === dateKey(today);
              const has = (perDay.get(dateKey(d)) ?? 0) > 0;
              return (
                <li key={dateKey(d)} className="space-y-1.5">
                  <p className="text-[11px] text-muted">{DAYS_SHORT[weekdayOf(d)]}</p>
                  <p className={`mx-auto grid size-9 place-items-center rounded-full text-sm ${isToday ? "bg-brand font-semibold text-brand-fg shadow-soft" : ""}`}>{d.day}</p>
                  <span aria-hidden="true" className={`mx-auto block size-1 rounded-full ${has ? (isToday ? "bg-foreground" : "bg-brand") : "bg-transparent"}`} />
                </li>
              );
            })}
          </ol>
          <div className="border-t border-line pt-3">
            <h3 className="mb-2 text-sm font-semibold">Próximas {apptWord}s</h3>
            {upcoming.length === 0 ? (
              <p className="py-3 text-sm text-muted">No hay {apptWord}s próximas.</p>
            ) : (
              <ul className="-mx-2 space-y-0.5">
                {upcoming.map((a) => {
                  const d = localDateOf(tz, a.startsAt);
                  const isToday = dateKey(d) === dateKey(today);
                  return (
                    <li key={a.id}>
                      <Link href={`/contactos/${a.contactId}`} className="press flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
                        <span className={`w-14 shrink-0 text-xs leading-tight ${isToday ? "font-semibold text-brand-ink" : "text-muted"}`}>
                          {isToday ? "Hoy" : `${DAYS_SHORT[weekdayOf(d)]} ${d.day}`}
                          <br />
                          <span className="font-mono text-foreground">{formatTime(a.startsAt, tz)}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{a.contactName ?? "Sin nombre"}</span>
                          <span className="block truncate text-xs text-muted">{a.service}</span>
                        </span>
                        <AppointmentBadge status={a.status} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="animate-enter flex flex-wrap items-center gap-5" style={stagger(7)}>
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand text-brand-fg shadow-soft">
            <Icon name="spark" size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">Agente IA · hoy</h2>
            <p className="text-sm text-muted">
              <AnimatedNumber value={replied} /> {replied === 1 ? "respuesta" : "respuestas"} · <AnimatedNumber value={handoffs} />{" "}
              {handoffs === 1 ? "derivada" : "derivadas"} ·{" "}
              <AnimatedNumber value={spent} format="money" />
            </p>
          </div>
          <Link href="/settings/agente" className="text-sm text-muted hover:text-foreground">Ver registro →</Link>
        </Card>
        <EmptyState className="animate-enter flex items-center">
          <span>
            ¿Primera vez? Abre el <Link href="/simulador" className="font-medium text-foreground underline">Simulador</Link> y
            escribe como si fueras un {words.contact.toLowerCase()}: el mensaje llega a la{" "}
            <Link href="/bandeja" className="font-medium text-foreground underline">Bandeja</Link> y, si el agente está activo, responde solo.
          </span>
        </EmptyState>
      </div>
    </div>
  );
}
