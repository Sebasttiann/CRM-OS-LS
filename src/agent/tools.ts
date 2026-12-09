/**
 * Herramientas del agente (docs/ESPECIFICACION.md, punto 6).
 *
 * Reglas que se cumplen AQUÍ, no en el prompt:
 *  - `contactId` y `conversationId` vienen del servidor (contexto), nunca del modelo.
 *  - Solo se reserva un horario que el sistema ofreció en ESTA conversación (`slot_offers`).
 *  - El texto de confirmación de una cita lo arma el servidor con los datos reales.
 *  - Una cita ajena, una oferta ajena o un argumento inválido devuelven error, no se ejecutan.
 */
import { searchDocuments } from "@/knowledge/search";
import { and, asc, eq, gt, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import {
  appointments,
  contacts,
  conversations,
  DEFAULT_RESCHEDULE_MIN_HOURS,
  knowledgeEntries,
  pipelineStages,
  resources,
  services,
  slotOffers,
  type BookingPolicy,
} from "@/db/schema";
import { logActivity } from "@/crm/activities";
import { changeStage, parseCustomFields, type CustomFieldDef } from "@/crm/contacts";
import { formatDayLabel, formatTime } from "@/lib/format";
import { ACTIVE_STATUSES, bookAppointment, findSlots, SchedulingError, setAppointmentStatus } from "@/scheduling/availability";
import { pickVaried } from "@/scheduling/engine";
import { addDays, localDateOf, parseDateKey, startOfLocalDay, wallClock } from "@/scheduling/time";
import type { ToolDefinition } from "./llm";

const HOUR = 60 * 60 * 1000;
export const OFFER_TTL_MIN = 30;

export type ToolContext = {
  db: Db;
  contactId: string;
  conversationId: string;
  timezone: string;
  policy: BookingPolicy;
  customFields: CustomFieldDef[];
  handoffMessage: string;
  now: Date;
  /** Mensajes que el SERVIDOR envía al cliente (confirmaciones, traspaso), en orden. */
  outbox: string[];
  state: {
    appointmentsCreated: string[];
    handoff: boolean;
    /** Ofertas creadas en ESTE turno: el cliente aún no las vio, así que no se pueden reservar todavía. */
    offeredThisTurn: Set<string>;
  };
};

type ToolResult = Record<string, unknown>;

type Tool<S extends z.ZodType> = {
  name: string;
  description: string;
  schema: S;
  run: (ctx: ToolContext, args: z.infer<S>) => Promise<ToolResult>;
};

const tool = <S extends z.ZodType>(t: Tool<S>) => t;

/** "martes 25 de noviembre, 10:00" en la zona del negocio. */
export function describeWhen(instant: Date, timezone: string) {
  return `${formatDayLabel(localDateOf(timezone, instant))}, ${formatTime(instant, timezone)}`;
}

/* ───────── Ofertas de horario ───────── */

async function offerSlots(
  ctx: ToolContext,
  input: { serviceId: string; resourceId?: string; from: Date; to: Date; franja?: "manana" | "tarde" | "cualquiera" },
) {
  const slots = await findSlots(ctx.db, {
    serviceId: input.serviceId,
    resourceId: input.resourceId,
    from: input.from,
    to: input.to,
    now: ctx.now,
  });
  const filtered = slots.filter((s) => {
    if (!input.franja || input.franja === "cualquiera") return true;
    const hour = wallClock(ctx.timezone, s.startsAt).hour;
    return input.franja === "manana" ? hour < 13 : hour >= 13;
  });
  const picked = pickVaried(filtered, ctx.timezone, 6);
  if (picked.length === 0) return [];

  const names = new Map(
    (await ctx.db.select({ id: resources.id, name: resources.name }).from(resources)).map((r) => [r.id, r.name]),
  );
  const multi = new Set(picked.map((p) => p.resourceId)).size > 1;
  const expiresAt = new Date(ctx.now.getTime() + OFFER_TTL_MIN * 60_000);
  const rows = await ctx.db
    .insert(slotOffers)
    .values(
      picked.map((s) => ({
        conversationId: ctx.conversationId,
        serviceId: input.serviceId,
        resourceId: s.resourceId,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        expiresAt,
      })),
    )
    .returning();
  for (const r of rows) ctx.state.offeredThisTurn.add(r.id);
  return rows.map((r) => ({
    offer_id: r.id,
    cuando: describeWhen(r.startsAt, ctx.timezone),
    ...(multi ? { con: names.get(r.resourceId) } : {}),
  }));
}

/** Valida que la oferta exista, sea de ESTA conversación, no esté usada ni vencida. */
async function validOffer(ctx: ToolContext, offerId: string) {
  const [offer] = await ctx.db
    .select()
    .from(slotOffers)
    .where(and(eq(slotOffers.id, offerId), eq(slotOffers.conversationId, ctx.conversationId)));
  if (!offer) return { error: "Ese horario no fue ofrecido en esta conversación. Usa ver_disponibilidad y elige uno de los offer_id." } as const;
  if (offer.usedAt) return { error: "Ese horario ya se usó. Usa ver_disponibilidad para ofrecer otros." } as const;
  if (offer.expiresAt <= ctx.now) return { error: "Esa oferta venció. Vuelve a consultar ver_disponibilidad." } as const;
  return { offer } as const;
}

async function ownAppointment(ctx: ToolContext, appointmentId: string) {
  const [appt] = await ctx.db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      status: appointments.status,
      serviceName: services.name,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(and(eq(appointments.id, appointmentId), eq(appointments.contactId, ctx.contactId)));
  if (!appt || !(ACTIVE_STATUSES as readonly string[]).includes(appt.status) || appt.startsAt <= ctx.now) {
    return { error: "No encontré esa cita entre las próximas citas de esta persona. Usa mis_citas." } as const;
  }
  return { appt } as const;
}

function startsWithin(ctx: ToolContext, startsAt: Date, hours: number) {
  return startsAt.getTime() - ctx.now.getTime() < hours * HOUR;
}

async function contactFirstName(ctx: ToolContext) {
  const [c] = await ctx.db.select({ name: contacts.fullName }).from(contacts).where(eq(contacts.id, ctx.contactId));
  return c?.name?.split(" ")[0] ?? "";
}

/** ¿Se le ofreció al cliente esta misma hora y servicio en un turno anterior de esta conversación? */
async function seenBefore(ctx: ToolContext, offer: typeof slotOffers.$inferSelect) {
  const rows = await ctx.db
    .select({ id: slotOffers.id })
    .from(slotOffers)
    .where(
      and(
        eq(slotOffers.conversationId, ctx.conversationId),
        eq(slotOffers.serviceId, offer.serviceId),
        eq(slotOffers.startsAt, offer.startsAt),
        gt(slotOffers.expiresAt, new Date(ctx.now.getTime() - OFFER_TTL_MIN * 60_000)),
      ),
    );
  return rows.some((r) => !ctx.state.offeredThisTurn.has(r.id));
}

/** Horarios ofrecidos en turnos anteriores que siguen vigentes (para recordárselos al modelo). */
export async function pendingOffers(db: Db, conversationId: string, now: Date, timezone: string) {
  const rows = await db
    .select({ id: slotOffers.id, startsAt: slotOffers.startsAt, service: services.name })
    .from(slotOffers)
    .innerJoin(services, eq(services.id, slotOffers.serviceId))
    .where(and(eq(slotOffers.conversationId, conversationId), isNull(slotOffers.usedAt), gt(slotOffers.expiresAt, now)))
    .orderBy(asc(slotOffers.startsAt))
    .limit(12);
  return rows.map((r) => `- ${r.service}, ${describeWhen(r.startsAt, timezone)} (offer_id ${r.id})`);
}

/** Reserva una oferta y deja la confirmación (armada por el servidor) en la bandeja de salida. */
async function bookOffer(ctx: ToolContext, offerId: string, verb: "agendada" | "reagendada") {
  const check = await validOffer(ctx, offerId);
  if ("error" in check) return { error: check.error };
  const { offer } = check;
  // Un horario solo se reserva si el cliente pudo verlo y elegirlo: no en el mismo turno en que se ofreció,
  // salvo que esa misma hora ya se le hubiera ofrecido en un turno anterior (el modelo volvió a consultar).
  if (ctx.state.offeredThisTurn.has(offer.id) && !(await seenBefore(ctx, offer))) {
    return {
      resultado: "esperar_eleccion",
      instruccion:
        "El cliente todavía no vio estos horarios. Preséntaselos en un mensaje (2 a 4 opciones) y espera a que elija. Reserva solo en tu siguiente respuesta, con el offer_id que elija.",
    };
  }
  try {
    const appt = await bookAppointment(ctx.db, {
      contactId: ctx.contactId,
      serviceId: offer.serviceId,
      resourceId: offer.resourceId,
      startsAt: offer.startsAt,
      source: "agent",
      now: ctx.now,
    });
    await ctx.db.update(slotOffers).set({ usedAt: ctx.now }).where(eq(slotOffers.id, offer.id));
    const [svc] = await ctx.db.select({ name: services.name }).from(services).where(eq(services.id, offer.serviceId));
    const name = await contactFirstName(ctx);
    const confirmation = `✅ Listo${name ? `, ${name}` : ""}: tu cita de ${svc?.name ?? "atención"} quedó ${verb} para el ${describeWhen(appt.startsAt, ctx.timezone)}.`;
    ctx.outbox.push(confirmation);
    ctx.state.appointmentsCreated.push(appt.id);
    return {
      resultado: "creada",
      appointment_id: appt.id,
      confirmacion_enviada: confirmation,
      instruccion: "El sistema YA envió la confirmación al cliente. No repitas fecha ni hora; como mucho ofrece ayuda adicional.",
    };
  } catch (err) {
    if (err instanceof SchedulingError && (err.code === "SLOT_TAKEN" || err.code === "SLOT_UNAVAILABLE")) {
      await ctx.db.update(slotOffers).set({ usedAt: ctx.now }).where(eq(slotOffers.id, offer.id));
      const day = localDateOf(ctx.timezone, offer.startsAt);
      const alternatives = await offerSlots(ctx, {
        serviceId: offer.serviceId,
        from: new Date(Math.max(startOfLocalDay(ctx.timezone, day).getTime(), ctx.now.getTime())),
        to: startOfLocalDay(ctx.timezone, addDays(day, 3)),
      });
      return {
        resultado: "slot_taken",
        mensaje: "Ese horario se acaba de ocupar. Ofrece estas alternativas.",
        horarios: alternatives,
      };
    }
    throw err;
  }
}

/* ───────── Las 12 herramientas ───────── */

const uuid = z.uuid();
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato AAAA-MM-DD");

export const TOOLS = [
  tool({
    name: "listar_servicios",
    description: "Lista los servicios que se pueden agendar (con service_id, duración y precio si lo hay).",
    schema: z.object({}),
    async run(ctx) {
      const rows = await ctx.db
        .select()
        .from(services)
        .where(and(eq(services.active, true), eq(services.bookableByAgent, true)))
        .orderBy(asc(services.position));
      return {
        servicios: rows.map((s) => ({
          service_id: s.id,
          nombre: s.name,
          duracion_min: s.durationMin,
          ...(s.priceCents !== null ? { precio: s.priceCents / 100 } : {}),
          ...(s.description ? { descripcion: s.description } : {}),
        })),
      };
    },
  }),
  tool({
    name: "ver_disponibilidad",
    description:
      "Busca horarios libres para un servicio y los deja reservados como ofertas por 30 minutos. Devuelve offer_id + hora legible. SOLO puedes ofrecer al cliente estos horarios.",
    schema: z.object({
      service_id: uuid.describe("service_id de listar_servicios"),
      desde: dateKey.describe("Primer día a buscar (AAAA-MM-DD, zona del negocio)"),
      hasta: dateKey.optional().describe("Último día (por defecto, una semana después)"),
      franja: z.enum(["manana", "tarde", "cualquiera"]).optional(),
      resource_id: uuid.optional(),
    }),
    async run(ctx, args) {
      const [svc] = await ctx.db.select().from(services).where(eq(services.id, args.service_id));
      if (!svc || !svc.active || !svc.bookableByAgent) return { error: "Ese servicio no existe o no se puede agendar por este medio." };
      const fromDay = parseDateKey(args.desde);
      if (!fromDay) return { error: "Fecha 'desde' no válida." };
      const toDay = args.hasta ? parseDateKey(args.hasta) : addDays(fromDay, 6);
      if (!toDay) return { error: "Fecha 'hasta' no válida." };
      const from = new Date(Math.max(startOfLocalDay(ctx.timezone, fromDay).getTime(), ctx.now.getTime()));
      const to = startOfLocalDay(ctx.timezone, addDays(toDay, 1));
      if (to.getTime() - from.getTime() > 21 * 24 * HOUR) return { error: "Busca como máximo 3 semanas a la vez." };
      const horarios = await offerSlots(ctx, { serviceId: svc.id, resourceId: args.resource_id, from, to, franja: args.franja });
      return horarios.length
        ? { servicio: svc.name, horarios }
        : { servicio: svc.name, horarios: [], mensaje: "No hay horarios libres en esas fechas. Ofrece buscar otros días." };
    },
  }),
  tool({
    name: "crear_cita",
    description: "Agenda la cita con un offer_id que devolvió ver_disponibilidad. Úsalo solo cuando el cliente eligió un horario.",
    schema: z.object({ offer_id: uuid }),
    run: (ctx, args) => bookOffer(ctx, args.offer_id, "agendada"),
  }),
  tool({
    name: "mis_citas",
    description: "Próximas citas de la persona con la que conversas.",
    schema: z.object({}),
    async run(ctx) {
      const rows = await ctx.db
        .select({ id: appointments.id, startsAt: appointments.startsAt, status: appointments.status, service: services.name })
        .from(appointments)
        .innerJoin(services, eq(services.id, appointments.serviceId))
        .where(
          and(
            eq(appointments.contactId, ctx.contactId),
            inArray(appointments.status, [...ACTIVE_STATUSES]),
            gt(appointments.startsAt, ctx.now),
          ),
        )
        .orderBy(asc(appointments.startsAt));
      return {
        citas: rows.map((r) => ({
          appointment_id: r.id,
          cuando: describeWhen(r.startsAt, ctx.timezone),
          servicio: r.service,
          estado: r.status === "confirmed" ? "confirmada" : "agendada",
        })),
      };
    },
  }),
  tool({
    name: "confirmar_cita",
    description:
      "Marca como confirmada una cita de esta persona. Úsalo cuando confirme que asistirá (por ejemplo, responde \"Confirmo\" a un recordatorio).",
    schema: z.object({ appointment_id: uuid }),
    async run(ctx, args) {
      const own = await ownAppointment(ctx, args.appointment_id);
      if ("error" in own) return { error: own.error };
      if (own.appt.status === "confirmed") return { resultado: "ya_estaba_confirmada" };
      await setAppointmentStatus(ctx.db, own.appt.id, "confirmed", null, "agent");
      const name = await contactFirstName(ctx);
      const text = `✅ Gracias${name ? `, ${name}` : ""}: tu asistencia a la cita de ${own.appt.serviceName} del ${describeWhen(own.appt.startsAt, ctx.timezone)} quedó confirmada.`;
      ctx.outbox.push(text);
      return { resultado: "confirmada", confirmacion_enviada: text, instruccion: "El sistema ya avisó. No repitas fecha ni hora." };
    },
  }),
  tool({
    name: "reagendar_cita",
    description: "Mueve una cita de esta persona a un horario ofrecido (offer_id de ver_disponibilidad).",
    schema: z.object({ appointment_id: uuid, offer_id: uuid }),
    async run(ctx, args) {
      const own = await ownAppointment(ctx, args.appointment_id);
      if ("error" in own) return { error: own.error };
      const limit = ctx.policy.reschedule_min_hours ?? DEFAULT_RESCHEDULE_MIN_HOURS;
      if (startsWithin(ctx, own.appt.startsAt, limit)) {
        return {
          resultado: "fuera_de_plazo",
          instruccion: `Faltan menos de ${limit} h: no se puede cambiar por aquí. Usa derivar_a_humano.`,
        };
      }
      const booked = await bookOffer(ctx, args.offer_id, "reagendada");
      if (booked.resultado !== "creada") return booked;
      await setAppointmentStatus(ctx.db, own.appt.id, "cancelled", "Reagendada por el agente", "agent");
      return { ...booked, cita_anterior: "cancelada" };
    },
  }),
  tool({
    name: "cancelar_cita",
    description: "Cancela una cita de esta persona. Respeta el plazo mínimo de cancelación.",
    schema: z.object({ appointment_id: uuid, motivo: z.string().trim().min(1).max(300) }),
    async run(ctx, args) {
      const own = await ownAppointment(ctx, args.appointment_id);
      if ("error" in own) return { error: own.error };
      if (startsWithin(ctx, own.appt.startsAt, ctx.policy.cancel_min_hours)) {
        return {
          resultado: "fuera_de_plazo",
          instruccion: `Faltan menos de ${ctx.policy.cancel_min_hours} h: no se puede cancelar por aquí. Usa derivar_a_humano.`,
        };
      }
      await setAppointmentStatus(ctx.db, own.appt.id, "cancelled", args.motivo, "agent");
      const text = `Tu cita de ${own.appt.serviceName} del ${describeWhen(own.appt.startsAt, ctx.timezone)} quedó cancelada.`;
      ctx.outbox.push(text);
      return { resultado: "cancelada", confirmacion_enviada: text, instruccion: "El sistema ya avisó la cancelación." };
    },
  }),
  tool({
    name: "actualizar_contacto",
    description: "Guarda datos que la persona te dio: nombre, correo o campos propios del negocio (claves de 'campos' según el contexto).",
    schema: z.object({
      nombre: z.string().trim().min(1).max(120).optional(),
      email: z.email().optional(),
      campos: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
    }),
    async run(ctx, args) {
      const [current] = await ctx.db.select().from(contacts).where(eq(contacts.id, ctx.contactId));
      if (!current) return { error: "Contacto no encontrado." };
      const provided = args.campos ?? {};
      const defs = ctx.customFields.filter((d) => d.key in provided);
      const unknown = Object.keys(provided).filter((k) => !ctx.customFields.some((d) => d.key === k));
      let parsed: Record<string, unknown> = {};
      try {
        parsed = parseCustomFields(defs, provided);
      } catch (err) {
        return { error: err instanceof Error ? err.message : "Datos no válidos." };
      }
      await ctx.db
        .update(contacts)
        .set({
          ...(args.nombre ? { fullName: args.nombre } : {}),
          ...(args.email ? { email: args.email } : {}),
          customFields: { ...current.customFields, ...parsed },
          updatedAt: ctx.now,
        })
        .where(eq(contacts.id, ctx.contactId));
      return { resultado: "guardado", ...(unknown.length ? { ignorados: unknown } : {}) };
    },
  }),
  tool({
    name: "registrar_nota",
    description: "Deja una nota interna para el equipo (no la ve el cliente).",
    schema: z.object({ texto: z.string().trim().min(1).max(1000) }),
    async run(ctx, args) {
      await logActivity(ctx.db, { contactId: ctx.contactId, kind: "note", body: args.texto, actor: "agent" });
      return { resultado: "nota guardada" };
    },
  }),
  tool({
    name: "mover_etapa",
    description: "Avanza a la persona a otra etapa del embudo (solo hacia adelante y solo etapas abiertas). Usa stage_key.",
    schema: z.object({ stage_key: z.string().min(1).max(60) }),
    async run(ctx, args) {
      const stages = await ctx.db.select().from(pipelineStages);
      const target = stages.find((s) => s.key === args.stage_key);
      if (!target) return { error: `Etapa desconocida. Opciones: ${stages.filter((s) => s.kind === "open").map((s) => s.key).join(", ")}` };
      if (target.kind !== "open") return { error: "Marcar como ganado o perdido lo decide una persona del equipo." };
      const [c] = await ctx.db.select({ stageId: contacts.stageId }).from(contacts).where(eq(contacts.id, ctx.contactId));
      const current = stages.find((s) => s.id === c?.stageId);
      if (current && target.position <= current.position) return { error: "Solo se puede avanzar de etapa, no retroceder." };
      await changeStage(ctx.db, ctx.contactId, target.id, "agent");
      return { resultado: `Etapa: ${target.name}` };
    },
  }),
  tool({
    name: "buscar_conocimiento",
    description: "Busca en la base de conocimiento del negocio: preguntas frecuentes, documentos y tablas (precios, ubicación, políticas…).",
    schema: z.object({ consulta: z.string().trim().min(2).max(200) }),
    async run(ctx, args) {
      const words = args.consulta
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 4)
        .slice(0, 6);
      const fts = sql`to_tsvector('spanish', ${knowledgeEntries.question} || ' ' || ${knowledgeEntries.answer}) @@ plainto_tsquery('spanish', ${args.consulta})`;
      const like = words.map((w) => or(ilike(knowledgeEntries.question, `%${w}%`), ilike(knowledgeEntries.answer, `%${w}%`)));
      const rows = await ctx.db
        .select({ q: knowledgeEntries.question, a: knowledgeEntries.answer })
        .from(knowledgeEntries)
        .where(and(eq(knowledgeEntries.active, true), or(fts, ...like)))
        .limit(3);
      const results = [...rows.map((r) => ({ pregunta: r.q, respuesta: r.a })), ...(await searchDocuments(ctx.db, args.consulta))];
      return results.length
        ? { resultados: results }
        : { resultados: [], mensaje: "No hay información sobre eso. No inventes: ofrece que una persona del equipo responda." };
    },
  }),
  tool({
    name: "derivar_a_humano",
    description:
      "Pasa la conversación a una persona del equipo: urgencias, quejas, temas médicos/legales, pedidos que no puedes resolver o si la persona lo pide.",
    schema: z.object({ motivo: z.string().trim().min(1).max(300), urgencia: z.enum(["baja", "media", "alta"]) }),
    async run(ctx, args) {
      const reason = `${args.urgencia === "alta" ? "URGENTE: " : ""}${args.motivo}`;
      await ctx.db
        .update(conversations)
        .set({ agentState: "handoff", handoffReason: reason })
        .where(eq(conversations.id, ctx.conversationId));
      await ctx.db.update(contacts).set({ needsHuman: true, updatedAt: ctx.now }).where(eq(contacts.id, ctx.contactId));
      await logActivity(ctx.db, { contactId: ctx.contactId, kind: "handoff", body: reason, actor: "agent" });
      ctx.outbox.push(ctx.handoffMessage);
      ctx.state.handoff = true;
      return { resultado: "derivado", instruccion: "El sistema ya envió el mensaje de traspaso. No escribas nada más." };
    },
  }),
];

export const TOOL_DEFINITIONS: ToolDefinition[] = TOOLS.map((t) => {
  const { $schema: _ignored, ...parameters } = z.toJSONSchema(t.schema) as Record<string, unknown>;
  void _ignored;
  return { type: "function", function: { name: t.name, description: t.description, parameters } };
});

/** Ejecuta una llamada del modelo: valida el nombre y los argumentos; nunca lanza por culpa del modelo. */
export async function runTool(ctx: ToolContext, name: string, rawArgs: string): Promise<ToolResult> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return { error: `Herramienta desconocida: ${name}` };
  let json: unknown;
  try {
    json = rawArgs?.trim() ? JSON.parse(rawArgs) : {};
  } catch {
    return { error: "Argumentos no válidos (JSON mal formado)." };
  }
  const parsed = t.schema.safeParse(json);
  if (!parsed.success) {
    return { error: `Argumentos no válidos: ${parsed.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`).join("; ")}` };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (t.run as (c: ToolContext, a: any) => Promise<ToolResult>)(ctx, parsed.data);
}
