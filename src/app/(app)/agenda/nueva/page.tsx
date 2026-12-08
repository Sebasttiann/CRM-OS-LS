import Link from "next/link";
import { connection } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { contacts, resources, services } from "@/db/schema";
import { inputClass } from "@/components/form";
import { formatDayLabel, formatMoney, formatTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { terminologyOf } from "@/lib/terminology";
import { findSlots, getBusiness } from "@/scheduling/availability";
import { uniqueStarts } from "@/scheduling/engine";
import { addDays, dateKey, localDateOf, parseDateKey, startOfLocalDay } from "@/scheduling/time";
import { buttonClass, cardClass, cx, EmptyState, Notice, PageHeader } from "@/components/ui";
import { BookForm } from "./book-form";

export const metadata = { title: "Nueva cita · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

export default async function NewAppointmentPage({ searchParams }: PageProps<"/agenda/nueva">) {
  await connection();
  await requireStaff();
  const db = getDb();
  const business = await getBusiness(db);
  const tz = business.timezone;
  const words = terminologyOf(business.nichePack);
  const params = await searchParams;

  const activeServices = await db
    .select()
    .from(services)
    .where(eq(services.active, true))
    .orderBy(asc(services.position), asc(services.name));

  const today = localDateOf(tz, new Date());
  const requestedDay = typeof params.fecha === "string" ? parseDateKey(params.fecha) : null;
  const day = requestedDay ?? today;
  const serviceId =
    typeof params.servicio === "string" && activeServices.some((s) => s.id === params.servicio)
      ? params.servicio
      : activeServices[0]?.id;
  const service = activeServices.find((s) => s.id === serviceId);
  const preselected = typeof params.contacto === "string" ? params.contacto : undefined;

  if (!service) {
    return (
      <Notice tone="amber">
        No hay servicios activos. Créalos en <Link href="/conocimiento/servicios" className="underline">Base de conocimiento → Servicios</Link>.
      </Notice>
    );
  }

  const [rawSlots, resourceRows, contactRows] = await Promise.all([
    findSlots(db, {
      serviceId: service.id,
      from: startOfLocalDay(tz, day),
      to: startOfLocalDay(tz, addDays(day, 1)),
      ignoreNotice: true,
    }),
    db.select({ id: resources.id, name: resources.name }).from(resources),
    db
      .select({ id: contacts.id, fullName: contacts.fullName, phone: contacts.phone })
      .from(contacts)
      .orderBy(asc(contacts.fullName))
      .limit(1000),
  ]);

  const multi = new Set(rawSlots.map((s) => s.resourceId)).size > 1;
  const slots = multi ? rawSlots : uniqueStarts(rawSlots);
  const resourceName = new Map(resourceRows.map((r) => [r.id, r.name]));

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title={`Nueva ${words.appointment.toLowerCase()}`} back={{ href: "/agenda", label: "Agenda" }} />

      {/* Paso 1: servicio y día (GET: cambia la URL y recalcula los horarios) */}
      <form className={cx(cardClass, "grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end")}>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{words.service}</span>
          <select name="servicio" defaultValue={service.id} className={inputClass}>
            {activeServices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.durationMin} min{s.priceCents !== null ? ` · ${formatMoney(s.priceCents, business.currency)}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Día</span>
          <input type="date" name="fecha" defaultValue={dateKey(day)} min={dateKey(today)} className={inputClass} />
        </label>
        {preselected ? <input type="hidden" name="contacto" value={preselected} /> : null}
        <button type="submit" className={buttonClass({ variant: "secondary", size: "lg" })}>
          Ver horarios
        </button>
      </form>

      <div className="flex items-center justify-between text-sm">
        <Link href={`/agenda/nueva?servicio=${service.id}&fecha=${dateKey(addDays(day, -1))}${preselected ? `&contacto=${preselected}` : ""}`} className="hover:underline">← Día anterior</Link>
        <span className="font-medium first-letter:uppercase">{formatDayLabel(day)}</span>
        <Link href={`/agenda/nueva?servicio=${service.id}&fecha=${dateKey(addDays(day, 1))}${preselected ? `&contacto=${preselected}` : ""}`} className="hover:underline">Día siguiente →</Link>
      </div>

      {slots.length === 0 ? (
        <EmptyState>
          No hay horarios libres ese día para {service.name}. Prueba otro día o revisa el{" "}
          <Link href="/conocimiento/horario" className="underline">horario de atención</Link>.
        </EmptyState>
      ) : (
        <BookForm
          key={`${service.id}-${dateKey(day)}`}
          serviceId={service.id}
          contactWord={words.contact}
          defaultContactId={contactRows.some((c) => c.id === preselected) ? preselected : undefined}
          slots={slots.map((s) => ({
            value: `${s.resourceId}|${s.startsAt.toISOString()}`,
            label: multi ? `${formatTime(s.startsAt, tz)} · ${resourceName.get(s.resourceId)}` : formatTime(s.startsAt, tz),
          }))}
          contacts={contactRows.map((c) => ({
            id: c.id,
            label: [c.fullName ?? "Sin nombre", c.phone].filter(Boolean).join(" · "),
          }))}
        />
      )}
    </div>
  );
}
