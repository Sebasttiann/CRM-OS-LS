import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { applyNichePack } from "../src/niche/apply";
import { bundledNiches } from "../src/niche/packs";
import { activities, appointments, businessSettings, contacts, conversations, messages, services, staff, authUser, webhookEvents } from "../src/db/schema";
import { ChannelError } from "../src/channels";
import { saveZernioConnection } from "../src/channels/connection";
import { createZernioAdapter, signZernioBody, verifyZernioSignature } from "../src/channels/zernio";
import { handleZernioWebhook } from "../src/channels/zernio-webhook";
import { listConversationTemplates, receiveInbound, sendStaffReply, sendStaffTemplate } from "../src/crm/messaging";
import { fetchAttachment } from "../src/channels/media";
import { sendAgentMessage } from "../src/agent/runner";
import { findSlots, bookAppointment } from "../src/scheduling/availability";
import { sendDueReminders } from "../src/scheduling/reminders";
import { runTick } from "../src/scheduling/tick";
import type { Db } from "../src/db/client";
import { createTestDb } from "./helpers";

const SECRET = "secreto-del-webhook-de-prueba";
const HOUR = 3_600_000;
let db: Db;

/** Respuesta de red simulada para Zernio. */
function stubFetch(handler: (url: string, init: RequestInit) => { status?: number; json: unknown }) {
  const calls: { url: string; init: RequestInit; body: Record<string, unknown> | null }[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init, body: init.body ? JSON.parse(String(init.body)) : null });
    const r = handler(url, init);
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

const okSend = () => ({ json: { success: true, data: { messageId: `zm-${Math.random().toString(36).slice(2)}` } } });

async function connect(extra: Partial<Parameters<typeof saveZernioConnection>[1]> = {}) {
  await saveZernioConnection(db, { apiKey: "zk_test", accountId: "acc-1", webhookSecret: SECRET, status: "active", ...extra });
}

function event(body: Record<string, unknown>) {
  const rawBody = JSON.stringify(body);
  return handleZernioWebhook(db, { rawBody, signature: signZernioBody(rawBody, SECRET) });
}

const received = (id: string, text = "Hola, ¿tienen turno mañana?", messageId = `m-${id}`) => ({
  id,
  event: "message.received",
  account: { accountId: "acc-1", platform: "whatsapp" },
  conversation: { id: "zconv-1", participantName: "Lucía" },
  message: { id: messageId, text, sender: { id: "51987654321", name: "Lucía" } },
});

beforeEach(async () => {
  ({ db } = await createTestDb());
  process.env.ENCRYPTION_KEY = "clave-de-cifrado-de-prueba-123456";
  await applyNichePack(db, bundledNiches.dental, { businessName: "Clínica Test", timezone: "America/Lima" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.ENCRYPTION_KEY;
});

describe("webhook de Zernio", () => {
  it("verifica la firma HMAC", () => {
    const body = '{"id":"e1"}';
    expect(verifyZernioSignature(body, signZernioBody(body, SECRET), SECRET)).toBe(true);
    expect(verifyZernioSignature(body, signZernioBody(body, "otro"), SECRET)).toBe(false);
    expect(verifyZernioSignature(body + " ", signZernioBody(body, SECRET), SECRET)).toBe(false);
    expect(verifyZernioSignature(body, null, SECRET)).toBe(false);
  });

  it("rechaza firmas inválidas y responde 503 si WhatsApp no está configurado", async () => {
    expect((await handleZernioWebhook(db, { rawBody: "{}", signature: "x" })).status).toBe(503);
    await connect();
    expect((await handleZernioWebhook(db, { rawBody: JSON.stringify(received("e1")), signature: "malo" })).status).toBe(401);
    expect(await db.select().from(webhookEvents)).toHaveLength(0);
  });

  it("un mensaje entrante crea contacto (con su teléfono) y pide respuesta del agente", async () => {
    await connect();
    const r = await event(received("e1"));
    expect(r.status).toBe(200);
    expect(r.replyTo).toBeTruthy();
    const [contact] = await db.select().from(contacts);
    expect(contact.phone).toBe("+51987654321");
    expect(contact.fullName).toBe("Lucía");
    const [conv] = await db.select().from(conversations);
    expect(conv.provider).toBe("zernio");
    expect(conv.channel).toBe("whatsapp");
    expect(conv.externalId).toBe("zconv-1");
  });

  it("7 · el mismo evento repetido se procesa una sola vez", async () => {
    await connect();
    await event(received("e1"));
    const again = await event(received("e1"));
    expect(again.body).toMatchObject({ duplicate: true });
    expect(again.replyTo).toBeUndefined();
    expect(await db.select().from(messages)).toHaveLength(1);
    expect(await db.select().from(webhookEvents)).toHaveLength(1);
  });

  it("7 · un evento que falló a medias se vuelve a procesar en el reintento", async () => {
    await connect();
    await db.insert(webhookEvents).values({ provider: "zernio", externalId: "e9", payload: {}, error: "falló" });
    const r = await event(received("e9"));
    expect(r.body).not.toHaveProperty("duplicate");
    expect(await db.select().from(messages)).toHaveLength(1);
  });

  it("ignora eventos de otra cuenta de Zernio", async () => {
    await connect();
    const r = await event({ ...received("e1"), account: { accountId: "otra", platform: "whatsapp" } });
    expect(r.body).toMatchObject({ ignored: "other_account" });
    expect(await db.select().from(messages)).toHaveLength(0);
  });

  it("si responden desde la app de WhatsApp Business, el agente se pausa", async () => {
    await connect();
    await event(received("e1"));
    const sent = {
      id: "e2",
      event: "message.sent",
      account: { accountId: "acc-1" },
      conversation: { id: "zconv-1" },
      message: { id: "out-1", text: "Hola Lucía, sí tenemos", source: "whatsapp_business_app" },
    };
    await event(sent);
    await event({ ...sent, id: "e3" }); // mismo mensaje en otro evento: no se duplica
    const out = await db.select().from(messages).where(eq(messages.direction, "out"));
    expect(out).toHaveLength(1);
    const [conv] = await db.select().from(conversations);
    expect(conv.agentState).toBe("paused");
  });

  it("actualiza el estado de entrega", async () => {
    await connect();
    const r = await event(received("e1"));
    const [conv] = await db.select().from(conversations).where(eq(conversations.id, r.replyTo!));
    await db.insert(messages).values({ conversationId: conv.id, direction: "out", sender: "agent", body: "Hola", externalId: "zm-1", status: "sent" });
    await event({ id: "e2", event: "message.read", account: { accountId: "acc-1" }, conversation: { id: "zconv-1" }, message: { id: "zm-1" } });
    const [msg] = await db.select().from(messages).where(eq(messages.externalId, "zm-1"));
    expect(msg.status).toBe("read");
  });
});

describe("mensajes enviados por el CRM y sus avisos", () => {
  // Zernio manda dos ids: `id` (interno) y `platformMessageId` (el que devuelve el envío).
  const notice = (eventId: string, name = "message.sent") => ({
    id: eventId,
    event: name,
    account: { accountId: "acc-1" },
    conversation: { id: "zconv-1" },
    message: { id: "interno-1", platformMessageId: "wamid-1", text: "Hola, soy Sofía", source: "cloud_api" },
  });

  async function setup() {
    await connect();
    const r = await event(received("e1"));
    stubFetch(() => ({ json: { success: true, data: { messageId: "wamid-1" } } }));
    return r.replyTo!;
  }
  const outgoing = () => db.select().from(messages).where(eq(messages.direction, "out"));

  it("el aviso de un mensaje propio no lo duplica y actualiza su estado", async () => {
    const conversationId = await setup();
    await sendAgentMessage(db, conversationId, "Hola, soy Sofía");
    await event(notice("e2"));
    await event(notice("e3", "message.delivered"));
    const out = await outgoing();
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ sender: "agent", externalId: "wamid-1", status: "delivered" });
  });

  it("si el aviso llega antes de guardar la respuesta, queda una sola y como del agente", async () => {
    const conversationId = await setup();
    await event(notice("e2"));
    await sendAgentMessage(db, conversationId, "Hola, soy Sofía");
    const out = await outgoing();
    expect(out).toHaveLength(1);
    expect(out[0].sender).toBe("agent");
    const [conv] = await db.select().from(conversations);
    expect(conv.agentState).toBe("active");
  });
});

describe("adjuntos", () => {
  const AUDIO_URL = "https://zernio.com/api/v1/whatsapp/media/m1?accountId=acc-1";
  const voiceEvent = {
    ...received("e1"),
    message: {
      id: "m-audio",
      text: null,
      attachments: [{ type: "audio", url: AUDIO_URL, payload: { voice: true } }],
      sender: { id: "51987654321", name: "Lucía" },
    },
  };

  it("un audio entrante guarda su referencia", async () => {
    await connect();
    await event(voiceEvent);
    const [msg] = await db.select().from(messages);
    expect(msg.body).toBe("[Audio]");
    expect(msg.media?.attachments).toEqual([{ kind: "audio", url: AUDIO_URL }]);
  });

  it("envía un archivo como formulario y lo guarda con la URL que devuelve Zernio", async () => {
    await connect();
    await event(received("e1"));
    const [conv] = await db.select().from(conversations);
    await db.insert(authUser).values({ id: "u1", name: "Eva", email: "eva@example.com" });
    const [member] = await db.insert(staff).values({ authUserId: "u1", fullName: "Eva", role: "admin" }).returning();
    let sentForm: FormData | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init: RequestInit) => {
      sentForm = init.body as FormData;
      return Response.json({ success: true, data: { messageId: "wamid-f", attachments: [{ type: "file", url: "https://media.zernio.com/x.pdf" }] } });
    }));
    await sendStaffReply(db, {
      conversationId: conv.id,
      staffId: member.id,
      body: "Aquí está",
      file: { name: "precios.pdf", mimeType: "application/pdf", data: new Uint8Array([1, 2, 3]) },
    });
    expect(sentForm?.get("accountId")).toBe("acc-1");
    expect(sentForm?.get("message")).toBe("Aquí está");
    expect((sentForm?.get("attachment") as File).name).toBe("precios.pdf");
    expect(sentForm?.has("voiceNote")).toBe(false);
    const [msg] = await db.select().from(messages).where(eq(messages.direction, "out"));
    expect(msg.media?.attachments).toEqual([{ kind: "file", name: "precios.pdf", mimeType: "application/pdf", url: "https://media.zernio.com/x.pdf" }]);
  });

  it("la nota de voz se marca como tal y rechaza tipos o tamaños no permitidos", async () => {
    const calls: FormData[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init: RequestInit) => {
      calls.push(init.body as FormData);
      return Response.json({ success: true, data: { messageId: "w1" } });
    }));
    await createZernioAdapter({ apiKey: "zk", accountId: "a" }).sendMedia({
      externalConversationId: "c",
      file: { name: "nota.webm", mimeType: "audio/webm", data: new Uint8Array([1]), voiceNote: true },
    });
    expect(calls[0].get("voiceNote")).toBe("true");

    const contact = await receiveInbound(db, { provider: "simulator", channel: "simulator", externalConversationId: "sim-f", externalMessageId: "f1", body: "Hola", contact: { name: "Ana" } });
    const base = { conversationId: contact.conversation.id, staffId: crypto.randomUUID(), body: "" };
    await expect(sendStaffReply(db, { ...base, file: { name: "a.html", mimeType: "text/html", data: new Uint8Array([1]) } })).rejects.toThrow(/tipo de archivo/);
    await expect(sendStaffReply(db, { ...base, file: { name: "a.pdf", mimeType: "application/pdf", data: new Uint8Array(4 * 1024 * 1024 + 1) } })).rejects.toThrow(/4 MB/);
  });

  it("la clave de API solo viaja a Zernio", async () => {
    const seen: (string | undefined)[] = [];
    const spy = (async (_url: unknown, init: RequestInit) => {
      seen.push((init.headers as Record<string, string>).authorization);
      return new Response("x");
    }) as typeof fetch;
    await fetchAttachment(AUDIO_URL, "zk", spy);
    await fetchAttachment("https://zernio.com.atacante.example/a", "zk", spy);
    expect(seen).toEqual(["Bearer zk", undefined]);
    await expect(fetchAttachment("http://zernio.com/a", "zk", spy)).rejects.toThrow();
  });
});

describe("plantillas desde la bandeja", () => {
  const approved = {
    name: "seguimiento",
    language: "es",
    status: "APPROVED",
    category: "UTILITY",
    components: [
      { type: "BODY", text: "Hola {{1}}, ¿seguimos con tu {{2}}?" },
      { type: "FOOTER", text: "Clínica Test" },
    ],
  };
  const withImage = { ...approved, name: "promo", components: [{ type: "HEADER", format: "IMAGE" }, ...approved.components] };
  const pendingOne = { ...approved, name: "borrador", status: "PENDING" };

  function stubTemplates() {
    return stubFetch((url) =>
      url.includes("whatsapp/templates")
        ? { json: { success: true, templates: [approved, withImage, pendingOne] } }
        : { json: { success: true, data: { messageId: "wamid-t" } } },
    );
  }

  async function closedConversation() {
    await connect();
    await event(received("e1"));
    await db.update(conversations).set({ lastInboundAt: new Date(Date.now() - 30 * HOUR) });
    const [conv] = await db.select().from(conversations);
    await db.insert(authUser).values({ id: "u2", name: "Eva", email: "eva2@example.com" });
    const [member] = await db.insert(staff).values({ authUserId: "u2", fullName: "Eva", role: "admin" }).returning();
    return { conversationId: conv.id, staffId: member.id };
  }

  it("solo lista las aprobadas y marca las que no se pueden enviar", async () => {
    const { conversationId } = await closedConversation();
    stubTemplates();
    const { templates } = await listConversationTemplates(db, conversationId);
    expect(templates.map((t) => [t.name, Boolean(t.unsupported)])).toEqual([["seguimiento", false], ["promo", true]]);
    expect(templates[0].variables).toEqual(["1", "2"]);
  });

  it("con la ventana cerrada el texto libre se rechaza y la plantilla se envía y se guarda", async () => {
    const base = await closedConversation();
    const calls = stubTemplates();
    await expect(sendStaffReply(db, { ...base, body: "Hola" })).rejects.toThrow(/24 h/);
    await sendStaffTemplate(db, { ...base, name: "seguimiento", language: "es", values: { "1": "Lucía", "2": "limpieza" } });
    expect(calls.at(-1)!.body).toMatchObject({
      template: { elements: [{ name: "seguimiento", components: [{ parameters: [{ text: "Lucía" }, { text: "limpieza" }] }] }] },
    });
    const [msg] = await db.select().from(messages).where(eq(messages.direction, "out"));
    expect(msg.body).toBe(["Hola Lucía, ¿seguimos con tu limpieza?", "Clínica Test"].join("\n"));
    expect(msg.externalId).toBe("wamid-t");
  });

  it("no envía plantillas sin aprobar, no compatibles o incompletas", async () => {
    const base = await closedConversation();
    const calls = stubTemplates();
    const send = (name: string, values: Record<string, string>) => sendStaffTemplate(db, { ...base, name, language: "es", values });
    await expect(send("borrador", {})).rejects.toThrow(/no está aprobada/);
    await expect(send("promo", {})).rejects.toThrow(/no se puede enviar/);
    await expect(send("seguimiento", { "1": "Lucía" })).rejects.toThrow(/variables/);
    expect(calls.every((c) => c.url.includes("whatsapp/templates"))).toBe(true);
  });
});

describe("Instagram y Messenger", () => {
  const from = (platform: string, accountId: string, id: string) => ({
    id,
    event: "message.received",
    account: { accountId, platform },
    conversation: { id: "conv-" + platform, participantName: "ana.ig" },
    message: { id: "m-" + id, text: "Hola", sender: { id: "17841400000000001" } },
  });
  const multi = () => connect({ instagramAccountId: "acc-ig", messengerAccountId: "acc-fb" });

  it("cada cuenta entra con su canal, sin teléfono y sin crear un contacto por mensaje", async () => {
    await multi();
    await event(from("instagram", "acc-ig", "i1"));
    await event(from("instagram", "acc-ig", "i2"));
    await event(from("facebook", "acc-fb", "f1"));
    const convs = await db.select().from(conversations);
    expect(convs.map((c) => c.channel).sort()).toEqual(["instagram", "messenger"]);
    const people = await db.select().from(contacts);
    expect(people).toHaveLength(2);
    expect(people.every((p) => p.phone === null && p.fullName === "ana.ig")).toBe(true);
  });

  it("ignora Instagram si esa cuenta no está configurada", async () => {
    await connect();
    const r = await event(from("instagram", "acc-ig", "i1"));
    expect(r.body).toMatchObject({ ignored: "other_account" });
  });

  it("responde por la cuenta del canal de la conversación", async () => {
    await multi();
    const r = await event(from("instagram", "acc-ig", "i1"));
    const calls = stubFetch(okSend);
    await sendAgentMessage(db, r.replyTo!, "¡Hola!");
    expect(calls[0].body).toMatchObject({ accountId: "acc-ig", message: "¡Hola!" });
  });

  it("con la ventana cerrada no ofrece plantillas fuera de WhatsApp", async () => {
    await multi();
    const r = await event(from("facebook", "acc-fb", "f1"));
    await expect(listConversationTemplates(db, r.replyTo!)).rejects.toThrow(/WhatsApp/);
  });
});

describe("adaptador de Zernio", () => {
  it("envía texto con la cuenta, la clave y una clave de idempotencia", async () => {
    const calls = stubFetch(okSend);
    const res = await createZernioAdapter({ apiKey: "zk", accountId: "acc-1" }).sendText({ externalConversationId: "zconv 1", to: null, text: "Hola" });
    expect(res.status).toBe("sent");
    expect(res.externalId).toMatch(/^zm-/);
    expect(calls[0].url).toBe("https://zernio.com/api/v1/inbox/conversations/zconv%201/messages");
    expect(calls[0].body).toEqual({ accountId: "acc-1", message: "Hola" });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer zk");
    expect(headers["idempotency-key"]).toBeTruthy();
  });

  it("envía plantillas con sus variables", async () => {
    const calls = stubFetch(okSend);
    await createZernioAdapter({ apiKey: "zk", accountId: "acc-1" }).sendTemplate({
      externalConversationId: "c1",
      template: { name: "recordatorio_cita", language: "es", params: ["Ana", "Limpieza, lunes 9:00"] },
    });
    expect(calls[0].body).toEqual({
      accountId: "acc-1",
      template: {
        elements: [
          {
            name: "recordatorio_cita",
            language: "es",
            components: [{ type: "body", parameters: [{ type: "text", text: "Ana" }, { type: "text", text: "Limpieza, lunes 9:00" }] }],
          },
        ],
      },
    });
  });

  it("errores claros: clave rechazada o envío no confirmado", async () => {
    stubFetch(() => ({ status: 401, json: {} }));
    await expect(createZernioAdapter({ apiKey: "x", accountId: "a" }).sendText({ externalConversationId: "c", to: null, text: "h" })).rejects.toThrow(/clave/);
    stubFetch(() => ({ json: { success: true, data: { partialFailure: true } } }));
    await expect(createZernioAdapter({ apiKey: "x", accountId: "a" }).sendText({ externalConversationId: "c", to: null, text: "h" })).rejects.toBeInstanceOf(ChannelError);
  });
});

describe("recordatorios", () => {
  async function appointmentAt(startsAt: Date, contactId: string, createdAt: Date) {
    const [svc] = await db.select().from(services).where(eq(services.name, "Limpieza dental"));
    const [slot] = (await findSlots(db, { serviceId: svc.id, from: startsAt, to: new Date(startsAt.getTime() + 3 * HOUR), now: new Date(startsAt.getTime() - 30 * HOUR) }));
    const appt = await bookAppointment(db, { contactId, serviceId: svc.id, resourceId: slot.resourceId, startsAt: slot.startsAt, source: "staff", now: new Date(startsAt.getTime() - 30 * HOUR) });
    await db.update(appointments).set({ createdAt }).where(eq(appointments.id, appt.id));
    return { ...appt, startsAt: slot.startsAt };
  }

  async function simulatorContact() {
    const r = await receiveInbound(db, { provider: "simulator", channel: "simulator", externalConversationId: "sim-x", externalMessageId: "s1", body: "Hola", contact: { name: "Ana Torres" } });
    return r.contactId;
  }

  it("envía el de 24 h una sola vez y luego el de 2 h", async () => {
    const contactId = await simulatorContact();
    const start = new Date("2026-12-09T10:00:00-05:00"); // miércoles
    const appt = await appointmentAt(start, contactId, new Date(start.getTime() - 72 * HOUR));

    const at20h = new Date(appt.startsAt.getTime() - 20 * HOUR);
    expect(await sendDueReminders(db, at20h)).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(await sendDueReminders(db, new Date(at20h.getTime() + 60_000))).toEqual({ sent: 0, skipped: 0, failed: 0 });

    const at90m = new Date(appt.startsAt.getTime() - 1.5 * HOUR);
    expect(await sendDueReminders(db, at90m)).toEqual({ sent: 1, skipped: 0, failed: 0 });

    const sent = await db.select().from(messages).where(eq(messages.sender, "system"));
    expect(sent).toHaveLength(2);
    expect(sent[0].body).toMatch(/^Hola Ana, te recordamos tu cita: Limpieza dental, miércoles, 9 de diciembre, 10:00\./);
    expect(sent[0].body).toContain("¿Nos confirmas tu asistencia?");
    expect(sent[1].body).not.toContain("¿Nos confirmas");
  });

  it("no recuerda una cita agendada hace un rato (ya dentro del plazo)", async () => {
    const contactId = await simulatorContact();
    const start = new Date("2026-12-09T10:00:00-05:00");
    const appt = await appointmentAt(start, contactId, new Date(start.getTime() - 5 * HOUR));
    expect(await sendDueReminders(db, new Date(appt.startsAt.getTime() - 4 * HOUR))).toEqual({ sent: 0, skipped: 1, failed: 0 });
  });

  /** Cita agendada hace 3 días y cuyo cliente no escribe desde entonces: ventana cerrada. */
  async function closedWindowAppointment() {
    await connect();
    await event(received("e1"));
    const [conv] = await db.select().from(conversations);
    const start = new Date("2026-12-09T10:00:00-05:00");
    const appt = await appointmentAt(start, conv.contactId, new Date(start.getTime() - 72 * HOUR));
    await db.update(conversations).set({ lastInboundAt: new Date(appt.startsAt.getTime() - 72 * HOUR) });
    return { appt, conv };
  }

  async function lastNote(contactId: string) {
    const notes = await db.select().from(activities).where(and(eq(activities.contactId, contactId), eq(activities.kind, "system")));
    return notes.at(-1)?.body;
  }

  it("WhatsApp fuera de la ventana: sin plantilla lo anota; con plantilla la envía", async () => {
    const { appt, conv } = await closedWindowAppointment();

    const at20h = new Date(appt.startsAt.getTime() - 20 * HOUR);
    expect(await sendDueReminders(db, at20h)).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(await lastNote(conv.contactId)).toMatch(/no hay plantilla/);
  });

  it("con plantilla configurada, el de 24 h la envía y el de 2 h no: ya no se puede reagendar", async () => {
    const { appt, conv } = await closedWindowAppointment();
    await connect({ reminderTemplate: { name: "recordatorio_cita", language: "es" } });
    const calls = stubFetch(okSend);

    expect(await sendDueReminders(db, new Date(appt.startsAt.getTime() - 20 * HOUR))).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(calls[0].body).toMatchObject({ template: { elements: [{ name: "recordatorio_cita", language: "es" }] } });

    expect(await sendDueReminders(db, new Date(appt.startsAt.getTime() - 1.5 * HOUR))).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(calls).toHaveLength(1);
    expect(await lastNote(conv.contactId)).toMatch(/venció el plazo/);
  });

  it("si el plazo para reagendar lo permite, el de 2 h sí envía la plantilla", async () => {
    const { appt } = await closedWindowAppointment();
    const [b] = await db.select().from(businessSettings);
    await db.update(businessSettings).set({ bookingPolicy: { ...b.bookingPolicy, reschedule_min_hours: 1 } });
    await connect({ reminderTemplate: { name: "recordatorio_cita", language: "es" } });
    const calls = stubFetch(okSend);

    expect(await sendDueReminders(db, new Date(appt.startsAt.getTime() - 1.5 * HOUR))).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(calls).toHaveLength(1);
  });

  it("el tick deja su latido", async () => {
    const now = new Date("2026-12-07T12:00:00Z");
    await runTick(db, now);
    const [b] = await db.select().from(businessSettings);
    expect(b.lastTickAt?.toISOString()).toBe(now.toISOString());
  });
});
