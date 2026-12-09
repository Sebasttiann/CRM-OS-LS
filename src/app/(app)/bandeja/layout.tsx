import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { pipelineStages } from "@/db/schema";
import { AutoRefresh } from "@/components/auto-refresh";
import { listConversations } from "@/crm/inbox";
import { formatListTime } from "@/lib/format";
import { getNicheContext } from "@/lib/niche-context";
import { requireStaff } from "@/lib/session";
import { InboxList, type InboxRow } from "./inbox-list";

export const instant = false;

/** Bandeja a tres columnas: la lista persiste mientras cambia la conversación abierta. */
export default async function InboxLayout({ children }: LayoutProps<"/bandeja">) {
  await connection();
  await requireStaff();
  const db = getDb();
  const [conversationRows, stages, { business }] = await Promise.all([
    listConversations(db),
    db.select({ id: pipelineStages.id, name: pipelineStages.name }).from(pipelineStages).orderBy(asc(pipelineStages.position)),
    getNicheContext(db),
  ]);
  const now = new Date();
  const rows: InboxRow[] = conversationRows.map((c) => ({
    id: c.id,
    name: c.contactName ?? c.contactPhone ?? "Sin nombre",
    phone: c.contactPhone,
    channel: c.channel,
    preview: c.last ? `${c.last.direction === "out" ? "Tú: " : ""}${c.last.body ?? ""}` : "Sin mensajes",
    time: c.lastMessageAt ? formatListTime(c.lastMessageAt, business.timezone, now) : "",
    unread: c.unreadCount,
    paused: c.agentState !== "active",
    stageId: c.stageId,
    stageName: c.stageName,
  }));

  return (
    <div className="flex h-[calc(100dvh-11.5rem)] min-h-[28rem] overflow-hidden rounded-2xl border border-line bg-canvas shadow-soft lg:h-[calc(100dvh-8.5rem)]">
      <AutoRefresh />
      <InboxList rows={rows} stages={stages} />
      {children}
    </div>
  );
}
