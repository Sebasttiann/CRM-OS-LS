/** Consultas de la bandeja: lista de conversaciones e hilo de mensajes. */
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { contacts, conversations, messages, pipelineStages, staff } from "@/db/schema";

export async function listConversations(db: Db, opts: { onlyUnread?: boolean; limit?: number } = {}) {
  const rows = await db
    .select({
      id: conversations.id,
      channel: conversations.channel,
      provider: conversations.provider,
      agentState: conversations.agentState,
      unreadCount: conversations.unreadCount,
      lastMessageAt: conversations.lastMessageAt,
      contactId: contacts.id,
      contactName: contacts.fullName,
      contactPhone: contacts.phone,
      needsHuman: contacts.needsHuman,
      stageId: contacts.stageId,
      stageName: pipelineStages.name,
    })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(pipelineStages, eq(pipelineStages.id, contacts.stageId))
    .where(opts.onlyUnread ? gt(conversations.unreadCount, 0) : undefined)
    .orderBy(sql`${conversations.lastMessageAt} desc nulls last`)
    .limit(opts.limit ?? 100);

  // Último mensaje de cada conversación (una consulta para todas).
  const ids = rows.map((r) => r.id);
  const last = ids.length
    ? await db
        .selectDistinctOn([messages.conversationId], {
          conversationId: messages.conversationId,
          body: messages.body,
          direction: messages.direction,
          sender: messages.sender,
        })
        .from(messages)
        .where(inArray(messages.conversationId, ids))
        .orderBy(messages.conversationId, desc(messages.createdAt))
    : [];
  const byId = new Map(last.map((m) => [m.conversationId, m]));
  return rows.map((r) => ({ ...r, last: byId.get(r.id) ?? null }));
}

export async function getThread(db: Db, conversationId: string, limit = 200) {
  const recent = await db
    .select({
      id: messages.id,
      direction: messages.direction,
      sender: messages.sender,
      body: messages.body,
      media: messages.media,
      status: messages.status,
      error: messages.error,
      createdAt: messages.createdAt,
      staffName: staff.fullName,
    })
    .from(messages)
    .leftJoin(staff, eq(staff.id, messages.senderStaffId))
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
  return recent.reverse();
}

export async function totalUnread(db: Db): Promise<number> {
  const [{ n }] = await db
    .select({ n: sql<number>`coalesce(sum(${conversations.unreadCount}), 0)::int` })
    .from(conversations)
    .where(and(gt(conversations.unreadCount, 0)));
  return n;
}

export async function simulatorContacts(db: Db) {
  return db
    .select({ id: contacts.id, fullName: contacts.fullName, phone: contacts.phone })
    .from(contacts)
    .orderBy(asc(contacts.fullName))
    .limit(500);
}
