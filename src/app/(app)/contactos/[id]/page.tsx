import { notFound } from "next/navigation";
import { connection } from "next/server";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { activities, appointments, contacts, conversations, pipelineStages, services, staff } from "@/db/schema";
import { formatDateTime } from "@/lib/format";
import { getNicheContext } from "@/lib/niche-context";
import { requireStaff } from "@/lib/session";
import { ContactForm } from "../contact-form";
import { APPOINTMENT_STATUS } from "@/components/appointment-status";
import { ButtonLink, Muted, Notice, PageHeader, SectionTitle } from "@/components/ui";
import { NoteForm } from "../note-form";

export const metadata = { title: "Contacto · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

const KIND_LABEL = {
  note: "Nota",
  task: "Tarea",
  stage_change: "Cambio de etapa",
  appointment: "Cita",
  handoff: "Pasó a una persona",
  system: "Sistema",
} as const;

export default async function ContactPage({ params }: PageProps<"/contactos/[id]">) {
  await connection();
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const db = getDb();
  const [contact] = await db.select().from(contacts).where(eq(contacts.id, id));
  if (!contact) notFound();
  const { business, words, customFields } = await getNicheContext(db);
  const tz = business.timezone;

  const [stages, appts, convs, timeline] = await Promise.all([
    db.select({ id: pipelineStages.id, name: pipelineStages.name }).from(pipelineStages).orderBy(asc(pipelineStages.position)),
    db
      .select({ id: appointments.id, startsAt: appointments.startsAt, status: appointments.status, service: services.name })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(eq(appointments.contactId, id))
      .orderBy(desc(appointments.startsAt))
      .limit(20),
    db.select().from(conversations).where(eq(conversations.contactId, id)).orderBy(desc(conversations.lastMessageAt)),
    db.select().from(activities).where(eq(activities.contactId, id)).orderBy(desc(activities.createdAt)).limit(50),
  ]);

  const staffIds = [...new Set(timeline.map((a) => a.actor).filter((a) => z.uuid().safeParse(a).success))];
  const staffNames = new Map(
    staffIds.length
      ? (await db.select({ id: staff.id, name: staff.fullName }).from(staff).where(inArray(staff.id, staffIds))).map((s) => [s.id, s.name])
      : [],
  );
  const actorName = (actor: string) => (actor === "agent" ? "Agente IA" : actor === "system" ? "Sistema" : (staffNames.get(actor) ?? "Equipo"));
  const now = new Date(); // página dinámica (connection()): se calcula en cada petición
  const upcoming = appts.filter((a) => a.startsAt >= now && (a.status === "scheduled" || a.status === "confirmed"));

  return (
    <div className="space-y-8">
      <PageHeader
        back={{ href: "/contactos", label: words.contacts }}
        title={contact.fullName ?? "Sin nombre"}
        description={[contact.phone, contact.email].filter(Boolean).join(" · ") || "Sin datos de contacto"}
        actions={
          <>
            {convs[0] ? <ButtonLink variant="secondary" href={`/bandeja/${convs[0].id}`}>Ver conversación</ButtonLink> : null}
            <ButtonLink href={`/agenda/nueva?contacto=${contact.id}`}>Agendar {words.appointment.toLowerCase()}</ButtonLink>
          </>
        }
      />

      {contact.aiSummary ? (
        <Notice><strong>Resumen del agente:</strong> {contact.aiSummary}</Notice>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
        <section className="space-y-3">
          <SectionTitle>Datos</SectionTitle>
          <ContactForm contact={contact} stages={stages} customFields={customFields} />
        </section>

        <div className="space-y-8">
          <section className="space-y-2">
            <SectionTitle>{words.appointment}s</SectionTitle>
            {appts.length === 0 ? (
              <Muted>Sin {words.appointment.toLowerCase()}s.</Muted>
            ) : (
              <ul className="space-y-1 text-sm">
                {appts.map((a) => (
                  <li key={a.id} className={upcoming.includes(a) ? "font-medium" : "text-muted"}>
                    {formatDateTime(a.startsAt, tz)} · {a.service} · {APPOINTMENT_STATUS[a.status].label}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            <SectionTitle>Línea de tiempo</SectionTitle>
            <NoteForm contactId={contact.id} />
            {timeline.length === 0 ? (
              <Muted>Sin actividad todavía.</Muted>
            ) : (
              <ol className="space-y-3 border-l border-line pl-4">
                {timeline.map((a) => (
                  <li key={a.id} className="text-sm">
                    <p className="text-xs text-muted">
                      {formatDateTime(a.createdAt, tz)} · {KIND_LABEL[a.kind]} · {actorName(a.actor)}
                    </p>
                    <p className="whitespace-pre-wrap">{a.body}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
