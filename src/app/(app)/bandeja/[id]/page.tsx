import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { activities, contacts, conversations, pipelineStages } from "@/db/schema";
import { ChatThread } from "@/components/chat";
import { ButtonLink, cx } from "@/components/ui";
import { CHANNEL_LABEL } from "@/channels/labels";
import { accountForChannel, getZernioConnection } from "@/channels/connection";
import { ChannelBadge } from "@/components/channel-icon";
import { getThread } from "@/crm/inbox";
import { agentBlockedReason, getAgentSettings } from "@/agent/settings";
import { formatDateTime } from "@/lib/format";
import { getNicheContext } from "@/lib/niche-context";
import { requireStaff } from "@/lib/session";
import { NoteForm } from "../../contactos/note-form";
import { setAgentStateAction } from "../actions";
import { ChatScroll } from "../chat-scroll";
import { initialsOf } from "@/lib/initials";
import { MarkRead } from "../mark-read";
import { ReplyBox } from "../reply-box";
import { StagePicker } from "../stage-picker";

export const metadata = { title: "Conversación · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

function PanelTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{children}</h2>;
}

export default async function ConversationPage({ params }: PageProps<"/bandeja/[id]">) {
  await connection();
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = getDb();
  const [conversation] = await db.select().from(conversations).where(eq(conversations.id, id));
  if (!conversation) notFound();
  const [[contact], items, { business, words, customFields }, stages] = await Promise.all([
    db.select().from(contacts).where(eq(contacts.id, conversation.contactId)),
    getThread(db, id),
    getNicheContext(db),
    db.select({ id: pipelineStages.id, name: pipelineStages.name }).from(pipelineStages).orderBy(asc(pipelineStages.position)),
  ]);
  const notes = await db
    .select({ id: activities.id, body: activities.body, createdAt: activities.createdAt })
    .from(activities)
    .where(and(eq(activities.contactId, contact.id), eq(activities.kind, "note")))
    .orderBy(desc(activities.createdAt))
    .limit(3);

  const paused = conversation.agentState !== "active";
  const agentBlocked = agentBlockedReason(await getAgentSettings(db));
  const whatsapp = conversation.provider === "zernio" ? await getZernioConnection(db) : null;
  const replyBlocked =
    conversation.provider === "simulator"
      ? undefined
      : whatsapp?.status !== "active" || !accountForChannel(whatsapp, conversation.channel)
        ? `Para responder por ${CHANNEL_LABEL[conversation.channel]} desde aquí, conéctalo en Ajustes → WhatsApp.`
        : undefined;

  const name = contact.fullName ?? contact.phone ?? "Sin nombre";
  const filled = customFields.filter((f) => {
    const v = (contact.customFields as Record<string, unknown>)[f.key];
    return v !== undefined && v !== null && v !== "";
  });

  return (
    <>
      <MarkRead conversationId={id} unread={conversation.unreadCount} />

      {/* Chat */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3">
          <Link href="/bandeja" aria-label="Volver a la bandeja" className="press -ml-1 grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-foreground lg:hidden">
            ←
          </Link>
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/15 text-sm font-semibold text-brand-ink">{initialsOf(name)}</span>
          <div className="min-w-0 flex-1">
            <Link href={`/contactos/${contact.id}`} className="block truncate font-semibold hover:underline">{name}</Link>
            <p className="truncate text-xs text-muted">
              <ChannelBadge channel={conversation.channel} />
              {contact.phone ? ` · ${contact.phone}` : ""}
            </p>
          </div>
          <ButtonLink href={`/agenda/nueva?contacto=${contact.id}`} size="sm" className="shrink-0">
            Agendar <span className="hidden sm:inline">{words.appointment.toLowerCase()}</span>
          </ButtonLink>
        </header>

        {agentBlocked || paused ? (
          <div className="space-y-1 border-b border-line bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            {agentBlocked ? (
              <p>
                {agentBlocked} <Link href="/settings/agente" className="underline">Configúralo en Ajustes → Agente IA</Link>.
              </p>
            ) : null}
            {paused ? <p>El agente IA está pausado aquí: solo responde el equipo.{conversation.handoffReason ? ` Motivo: ${conversation.handoffReason}` : ""}</p> : null}
          </div>
        ) : null}

        <ChatScroll count={items.length} resetKey={id}>
          <ChatThread items={items} timezone={business.timezone} perspective="staff" />
        </ChatScroll>

        <div className="border-t border-line bg-surface px-4 py-3">
          <ReplyBox
            key={id}
            conversationId={id}
            blockedReason={replyBlocked}
            window24h={
              conversation.provider === "simulator"
                ? undefined
                : {
                    lastInboundAt: conversation.lastInboundAt?.getTime() ?? null,
                    // Página dinámica (connection()): la hora es la de esta petición.
                    serverNow: new Date().getTime(),
                  }
            }
            channel={conversation.channel}
            templates={conversation.channel === "whatsapp" && conversation.provider === "zernio"}
            contactName={contact.fullName}
          />
        </div>
      </section>

      {/* Detalles (pantallas anchas) */}
      <aside aria-label="Detalles del contacto" className="hidden w-72 shrink-0 overflow-y-auto border-l border-line bg-surface xl:block">
        <div className="space-y-5 p-4">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-brand/15 font-semibold text-brand-ink">{initialsOf(name)}</span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{name}</p>
              <p className="truncate text-xs text-muted">{contact.phone ?? contact.email ?? "Sin teléfono"}</p>
            </div>
          </div>

          <form action={setAgentStateAction} className="flex items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-2.5">
            <input type="hidden" name="conversationId" value={id} />
            <input type="hidden" name="agentState" value={paused ? "active" : "paused"} />
            <span>
              <span className="block text-sm font-medium">IA en esta conversación</span>
              <span className="block text-xs text-muted">{paused ? "Pausada" : "Respondiendo"}</span>
            </span>
            <button
              type="submit"
              role="switch"
              aria-checked={!paused}
              aria-label={paused ? "Reactivar agente IA" : "Pausar agente IA"}
              className={cx("press relative h-6 w-11 shrink-0 rounded-full transition-colors", paused ? "bg-line" : "bg-brand")}
            >
              <span className={cx("absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left]", paused ? "left-0.5" : "left-[1.375rem]")} />
            </button>
          </form>

          <section>
            <PanelTitle>Etapa del pipeline</PanelTitle>
            {stages.length ? <StagePicker contactId={contact.id} stages={stages} current={contact.stageId} /> : <p className="text-sm text-muted">Sin etapas.</p>}
          </section>

          <section>
            <PanelTitle>Ficha</PanelTitle>
            {contact.aiSummary ? <p className="mb-2 rounded-lg bg-surface-2 p-2.5 text-xs">{contact.aiSummary}</p> : null}
            {filled.length === 0 && !contact.aiSummary ? (
              <p className="text-xs text-muted">Todavía vacía. Aquí aparece lo que el agente averigua mientras conversa, y puedes completarlo en la <Link href={`/contactos/${contact.id}`} className="underline">ficha del contacto</Link>.</p>
            ) : (
              <dl className="space-y-1.5 text-sm">
                {filled.map((f) => {
                  const v = (contact.customFields as Record<string, unknown>)[f.key];
                  return (
                    <div key={f.key} className="flex justify-between gap-3">
                      <dt className="text-muted">{f.label}</dt>
                      <dd className="text-right font-medium">{typeof v === "boolean" ? (v ? "Sí" : "No") : String(v)}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </section>

          <section>
            <PanelTitle>Notas</PanelTitle>
            <NoteForm contactId={contact.id} />
            {notes.length ? (
              <ul className="mt-3 space-y-2">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-lg bg-surface-2 p-2.5 text-xs">
                    <p className="whitespace-pre-wrap">{n.body}</p>
                    <p className="mt-1 text-muted">{formatDateTime(n.createdAt, business.timezone)}</p>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <Link href={`/contactos/${contact.id}`} className="block text-sm text-muted hover:text-foreground hover:underline">Ver ficha completa →</Link>
        </div>
      </aside>
    </>
  );
}
