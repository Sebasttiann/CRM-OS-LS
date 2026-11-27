import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { applyNichePack } from "../src/niche/apply";
import { bundledNiches } from "../src/niche/packs";
import { activities, authUser, contacts, conversations, messages, pipelineStages, staff } from "../src/db/schema";
import { ChannelError } from "../src/channels";
import { changeStage, ContactError, createContact, listContacts, parseCustomFields } from "../src/crm/contacts";
import { markRead, receiveInbound, sendStaffReply } from "../src/crm/messaging";
import type { Db } from "../src/db/client";
import { createTestDb } from "./helpers";

let db: Db;
let staffId: string;
beforeEach(async () => {
  ({ db } = await createTestDb());
  await applyNichePack(db, bundledNiches.dental, { businessName: "Clínica Test", timezone: "America/Lima" });
  await db.insert(authUser).values({ id: "u1", name: "Recepción", email: "recepcion@test.test" });
  [{ id: staffId }] = await db.insert(staff).values({ authUserId: "u1", fullName: "Recepción", role: "admin" }).returning();
});

const inbound = (id: string, body = "Hola, quiero una cita", extra: Partial<Parameters<typeof receiveInbound>[1]> = {}) =>
  receiveInbound(db, {
    provider: "zernio",
    channel: "whatsapp",
    externalConversationId: "conv-1",
    externalMessageId: id,
    body,
    contact: { phone: "+51 999 888 777", name: "Luis" },
    ...extra,
  });

const simulated = (id: string, body: string) =>
  receiveInbound(db, {
    provider: "simulator",
    channel: "simulator",
    externalConversationId: "sim-x",
    externalMessageId: id,
    body,
    contact: { name: "Prueba" },
  });

describe("mensajes entrantes", () => {
  it("crea contacto (en la primera etapa), conversación y mensaje", async () => {
    const r = await inbound("m1");
    expect(r.duplicate).toBe(false);
    const [contact] = await db.select().from(contacts);
    expect(contact.phone).toBe("+51999888777");
    expect(contact.source).toBe("whatsapp");
    const [first] = await db.select().from(pipelineStages).where(eq(pipelineStages.position, 0));
    expect(contact.stageId).toBe(first.id);
    expect(r.conversation.unreadCount).toBe(1);
    expect(r.conversation.lastInboundAt).toBeInstanceOf(Date);
  });

  it("un mensaje del proveedor se procesa una sola vez (webhook repetido)", async () => {
    await inbound("m1");
    const again = await inbound("m1");
    expect(again.duplicate).toBe(true);
    expect(await db.select().from(messages)).toHaveLength(1);
    const [conv] = await db.select().from(conversations);
    expect(conv.unreadCount).toBe(1);
  });

  it("reutiliza contacto y conversación; no pisa el nombre puesto por el personal", async () => {
    await inbound("m1");
    await db.update(contacts).set({ fullName: "Luis Rojas (paciente)" });
    await inbound("m2", "¿Tienen horario el sábado?", { contact: { phone: "+51999888777", name: "Lucho" } });
    expect(await db.select().from(contacts)).toHaveLength(1);
    expect(await db.select().from(conversations)).toHaveLength(1);
    const [contact] = await db.select().from(contacts);
    expect(contact.fullName).toBe("Luis Rojas (paciente)");
    const [conv] = await db.select().from(conversations);
    expect(conv.unreadCount).toBe(2);
  });

  it("rechaza mensajes vacíos", async () => {
    await expect(inbound("m1", "   ")).rejects.toThrow();
  });
});

describe("respuestas del personal", () => {
  it("por el Simulador: se guarda como entregada y deja la conversación leída", async () => {
    const r = await simulated("s1", "Hola");
    const msg = await sendStaffReply(db, { conversationId: r.conversation.id, staffId, body: "¡Hola! ¿En qué te ayudo?" });
    expect(msg.direction).toBe("out");
    expect(msg.sender).toBe("staff");
    expect(msg.status).toBe("delivered");
    const [conv] = await db.select().from(conversations).where(eq(conversations.id, r.conversation.id));
    expect(conv.unreadCount).toBe(0);
    expect(conv.lastMessageAt?.getTime()).toBe(msg.createdAt.getTime());
  });

  it("por un canal sin conectar (WhatsApp sin configurar) da un error claro y no guarda nada", async () => {
    const r = await inbound("m1");
    await expect(sendStaffReply(db, { conversationId: r.conversation.id, staffId, body: "Hola" })).rejects.toBeInstanceOf(
      ChannelError,
    );
    expect(await db.select().from(messages)).toHaveLength(1);
  });

  it("rechaza respuestas vacías", async () => {
    const r = await simulated("s1", "Hola");
    await expect(sendStaffReply(db, { conversationId: r.conversation.id, staffId, body: "  " })).rejects.toThrow();
  });

  it("markRead pone los no leídos en cero", async () => {
    const r = await inbound("m1");
    await markRead(db, r.conversation.id);
    const [conv] = await db.select().from(conversations);
    expect(conv.unreadCount).toBe(0);
  });
});

describe("contactos", () => {
  const defs = bundledNiches.dental.custom_fields;

  it("valida los campos personalizados del nicho", () => {
    const select = defs.find((d) => d.type === "select");
    if (select) expect(() => parseCustomFields(defs, { [select.key]: "no-existe" })).toThrow(ContactError);
    const bool = defs.find((d) => d.type === "boolean");
    if (bool) expect(parseCustomFields(defs, { [bool.key]: "on" })[bool.key]).toBe(true);
    expect(parseCustomFields(defs, { inventado: "x" })).not.toHaveProperty("inventado");
  });

  it("no permite dos contactos con el mismo teléfono", async () => {
    await createContact(db, { fullName: "Ana", phone: "999 111 222" }, defs);
    await expect(createContact(db, { fullName: "Otra Ana", phone: "+999111222" }, defs)).rejects.toThrow(
      "Ya existe un contacto con ese teléfono.",
    );
  });

  it("cambiar de etapa queda en la línea de tiempo", async () => {
    const c = await createContact(db, { fullName: "Ana" }, defs);
    const stages = await db.select().from(pipelineStages).orderBy(pipelineStages.position);
    await changeStage(db, c.id, stages[1].id, "staff-1");
    const [act] = await db.select().from(activities).where(eq(activities.contactId, c.id));
    expect(act.kind).toBe("stage_change");
    expect(act.body).toBe(`${stages[0].name} → ${stages[1].name}`);
  });

  it("busca por nombre (sin mayúsculas) y por dígitos del teléfono", async () => {
    await createContact(db, { fullName: "María Pérez", phone: "+51 987 654 321" }, defs);
    await createContact(db, { fullName: "Jorge Díaz" }, defs);
    expect((await listContacts(db, { q: "maría" })).rows.map((r) => r.fullName)).toEqual(["María Pérez"]);
    expect((await listContacts(db, { q: "654 321" })).rows.map((r) => r.fullName)).toEqual(["María Pérez"]);
    expect((await listContacts(db, { q: "100%" })).total).toBe(0);
  });
});
