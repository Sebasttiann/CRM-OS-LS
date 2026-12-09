/**
 * Recordatorios de cita: 24 h y 2 h antes (columnas reminder_24h_sent_at / reminder_2h_sent_at).
 * Dentro de la ventana de 24 h de WhatsApp se envía texto; fuera, la plantilla aprobada que se
 * configure en Ajustes → WhatsApp. Si no se puede enviar, queda anotado en la ficha del contacto.
 * La plantilla invita a reagendar, así que a las 2 h no se envía si ya venció el plazo para hacerlo.
 */
import { and, desc, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { saveOutbound } from "@/crm/messaging";
import type { Db } from "@/db/client";
import { appointments, contacts, conversations, DEFAULT_RESCHEDULE_MIN_HOURS, services } from "@/db/schema";
import { canSendFreeText, getAdapter } from "@/channels";
import { getZernioConnection } from "@/channels/connection";
import { logActivity } from "@/crm/activities";
import { getNicheContext } from "@/lib/niche-context";
import { describeWhen } from "@/agent/tools";
import { ACTIVE_STATUSES } from "./availability";

const HOUR = 60 * 60 * 1000;

export type ReminderSummary = { sent: number; skipped: number; failed: number };

export async function sendDueReminders(db: Db, now = new Date()): Promise<ReminderSummary> {
  const summary: ReminderSummary = { sent: 0, skipped: 0, failed: 0 };
  const { business, words } = await getNicheContext(db);
  const tz = business.timezone;
  const rescheduleLimit = (business.bookingPolicy.reschedule_min_hours ?? DEFAULT_RESCHEDULE_MIN_HOURS) * HOUR;

  const due = await db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      createdAt: appointments.createdAt,
      r24: appointments.reminder24hSentAt,
      r2: appointments.reminder2hSentAt,
      status: appointments.status,
      contactId: contacts.id,
      contactName: contacts.fullName,
      optedOut: contacts.optedOut,
      service: services.name,
    })
    .from(appointments)
    .innerJoin(contacts, eq(contacts.id, appointments.contactId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        inArray(appointments.status, [...ACTIVE_STATUSES]),
        gt(appointments.startsAt, now),
        lte(appointments.startsAt, new Date(now.getTime() + 24 * HOUR)),
        or(isNull(appointments.reminder24hSentAt), isNull(appointments.reminder2hSentAt)),
      ),
    );

  for (const a of due) {
    const left = a.startsAt.getTime() - now.getTime();
    const kind: "24h" | "2h" | null = left <= 2 * HOUR ? (a.r2 ? null : "2h") : a.r24 ? null : "24h";
    if (!kind) continue;
    const column = kind === "2h" ? appointments.reminder2hSentAt : appointments.reminder24hSentAt;
    const columnKey = kind === "2h" ? "reminder2hSentAt" : "reminder24hSentAt";

    // Se "reserva" el envío antes de mandar: dos ticks simultáneos nunca envían dos veces.
    const claimed = await db
      .update(appointments)
      .set({ [columnKey]: now, ...(kind === "2h" ? { reminder24hSentAt: a.r24 ?? now } : {}) })
      .where(and(eq(appointments.id, a.id), isNull(column)))
      .returning({ id: appointments.id });
    if (!claimed.length) continue;

    // Agendada hace poco (ya dentro del plazo): el recordatorio no aporta nada.
    const windowStart = a.startsAt.getTime() - (kind === "2h" ? 2 : 24) * HOUR;
    if (a.createdAt.getTime() > windowStart || a.optedOut) {
      summary.skipped++;
      continue;
    }

    const first = a.contactName?.split(" ")[0] ?? "";
    const when = describeWhen(a.startsAt, tz);
    const intro = `Hola${first ? ` ${first}` : ""}, te recordamos tu ${words.appointment.toLowerCase()}: ${a.service}, ${when}.`;
    // Mismo texto que la plantilla `recordatorio_cita`: pide confirmar o reagendar.
    const askText = `${intro}\n\n¿Nos confirmas tu asistencia? Si no puedes venir, con gusto te ayudamos a reagendar para otro día.`;
    // En texto libre solo se pide confirmar en el de 24 h y a quien aún no lo hizo.
    const text = kind === "24h" && a.status !== "confirmed" ? askText : `${intro} Te esperamos. Si no puedes asistir, respóndenos este mensaje.`;

    const convs = await db
      .select()
      .from(conversations)
      .where(eq(conversations.contactId, a.contactId))
      .orderBy(desc(conversations.lastMessageAt));
    // Donde se pueda escribir libremente; si no, WhatsApp, que es el único con plantillas.
    const conv =
      convs.find((c) => canSendFreeText(c.provider, c.lastInboundAt, now)) ?? convs.find((c) => c.channel === "whatsapp") ?? convs[0];
    if (!conv) {
      await logActivity(db, { contactId: a.contactId, kind: "system", body: `Recordatorio (${kind}) no enviado: no hay conversación con este contacto.` });
      summary.skipped++;
      continue;
    }

    try {
      const adapter = await getAdapter(db, conv.provider, conv.channel);
      let body = text;
      let sent;
      if (canSendFreeText(conv.provider, conv.lastInboundAt, now)) {
        sent = await adapter.sendText({ externalConversationId: conv.externalId, to: null, text });
      } else {
        if (kind === "2h" && left < rescheduleLimit) {
          await logActivity(db, {
            contactId: a.contactId,
            kind: "system",
            body: `Recordatorio (2h) no enviado: pasaron más de 24 h desde su último mensaje y la plantilla invita a reagendar, pero ya venció el plazo para hacerlo.`,
          });
          summary.skipped++;
          continue;
        }
        const template = (await getZernioConnection(db))?.settings.reminderTemplate;
        if (conv.channel !== "whatsapp" || !template || !adapter.sendTemplate) {
          await logActivity(db, {
            contactId: a.contactId,
            kind: "system",
            body: `Recordatorio (${kind}) no enviado: pasaron más de 24 h desde su último mensaje y no hay plantilla de recordatorio configurada (Ajustes → WhatsApp).`,
          });
          summary.skipped++;
          continue;
        }
        sent = await adapter.sendTemplate({
          externalConversationId: conv.externalId,
          template: { name: template.name, language: template.language, params: [first || "hola", `${a.service}, ${when}`] },
        });
        body = `[Plantilla ${template.name}] ${askText}`;
      }
      await saveOutbound(db, {
        conversationId: conv.id,
        direction: "out",
        sender: "system",
        body,
        status: sent.status,
        externalId: sent.externalId ?? null,
        createdAt: now,
      });
      await db.update(conversations).set({ lastMessageAt: now }).where(eq(conversations.id, conv.id));
      await logActivity(db, { contactId: a.contactId, kind: "system", body: `Recordatorio (${kind}) enviado.` });
      summary.sent++;
    } catch (err) {
      await logActivity(db, {
        contactId: a.contactId,
        kind: "system",
        body: `Recordatorio (${kind}) falló: ${err instanceof Error ? err.message : "error"}`,
      });
      summary.failed++;
    }
  }
  return summary;
}
