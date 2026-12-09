/**
 * Esquema del CRM Opensource (20 tablas). Ver docs/ESPECIFICACION.md, punto 3.
 *
 * Reglas que NO se pueden expresar en Drizzle viven en una migración escrita a mano:
 *   drizzle/0001_constraints.sql  → extensión btree_gist y la restricción `no_double_booking`.
 *
 * Las 4 tablas de autenticación (user, session, account, verification) siguen el formato
 * que espera better-auth (ids de texto, camelCase en el código). No renombrar columnas.
 */
import type { MessageMedia } from "../channels/media";
import { sql, type SQL } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

/* ───────────── Valores permitidos (una sola fuente de verdad) ───────────── */

export const STAFF_ROLES = ["admin", "staff"] as const;
export const CHANNEL_PROVIDERS = ["zernio", "meta"] as const;
export const CONNECTION_STATUSES = ["pending", "active", "error"] as const;
export const RESOURCE_KINDS = ["person", "room", "equipment"] as const;
export const APPOINTMENT_STATUSES = [
  "scheduled",
  "confirmed",
  "completed",
  "no_show",
  "cancelled",
] as const;
export const APPOINTMENT_SOURCES = ["agent", "staff", "web"] as const;
export const STAGE_KINDS = ["open", "won", "lost"] as const;
export const KNOWLEDGE_KINDS = ["text", "file", "table"] as const;
export const CONTACT_SOURCES = [
  "whatsapp",
  "web_form",
  "simulator",
  "manual",
  "import",
] as const;
export const ACTIVITY_KINDS = [
  "note",
  "task",
  "stage_change",
  "appointment",
  "handoff",
  "system",
] as const;
export const CHANNELS = [
  "whatsapp",
  "instagram",
  "messenger",
  "web",
  "simulator",
] as const;
export const CONVERSATION_PROVIDERS = ["zernio", "meta", "simulator"] as const;
export const CONVERSATION_STATUSES = ["open", "closed"] as const;
export const AGENT_STATES = ["active", "paused", "handoff"] as const;
export const MESSAGE_DIRECTIONS = ["in", "out"] as const;
export const MESSAGE_SENDERS = ["contact", "agent", "staff", "system"] as const;
export const MESSAGE_STATUSES = [
  "queued",
  "sent",
  "delivered",
  "read",
  "failed",
] as const;
export const JOB_STATUSES = ["pending", "running", "done", "failed"] as const;
export const RUN_OUTCOMES = ["replied", "handoff", "skipped", "error"] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export type AppointmentSource = (typeof APPOINTMENT_SOURCES)[number];
export type StageKind = (typeof STAGE_KINDS)[number];
export type ContactSource = (typeof CONTACT_SOURCES)[number];
export type Channel = (typeof CHANNELS)[number];
export type ConversationProvider = (typeof CONVERSATION_PROVIDERS)[number];
export type AgentState = (typeof AGENT_STATES)[number];
export type MessageSender = (typeof MESSAGE_SENDERS)[number];
export type JobStatus = (typeof JOB_STATUSES)[number];

export type ConnectionSettings = {
  /** Cuenta de WhatsApp. */
  accountId?: string;
  instagramAccountId?: string;
  messengerAccountId?: string;
  /** Plantilla aprobada para recordatorios fuera de la ventana de 24 h. Variables: {{1}} nombre, {{2}} cita. */
  reminderTemplate?: { name: string; language: string };
};

export type BookingPolicy = {
  slot_step_min: number;
  min_notice_hours: number;
  booking_window_days: number;
  cancel_min_hours: number;
  /** Opcional: las instalaciones anteriores no lo tienen guardado. */
  reschedule_min_hours?: number;
};

/** Menor que el de cancelación: el recordatorio sale 24 h antes y debe permitir reagendar. */
export const DEFAULT_RESCHEDULE_MIN_HOURS = 3;

export const DEFAULT_BOOKING_POLICY: BookingPolicy = {
  slot_step_min: 15,
  min_notice_hours: 2,
  booking_window_days: 30,
  cancel_min_hours: 24,
};

/* ───────────── Ayudas ───────────── */

const pk = () => uuid("id").primaryKey().defaultRandom();
const tstz = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => tstz("created_at").notNull().defaultNow();
const updatedAt = () => tstz("updated_at").notNull().defaultNow();

/** `col in ('a','b',…)` para las restricciones CHECK. */
const oneOf = (col: AnyPgColumn, values: readonly string[]): SQL =>
  sql`${col} in (${sql.raw(values.map((v) => `'${v}'`).join(", "))})`;

/* ═════════════════════════ AUTENTICACIÓN (better-auth) ═════════════════════════ */

export const authUser = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const authSession = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: tstz("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const authAccount = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: tstz("access_token_expires_at"),
    refreshTokenExpiresAt: tstz("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const authVerification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: tstz("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ═════════════════════════ NEGOCIO ═════════════════════════ */

export const businessSettings = pgTable(
  "business_settings",
  {
    id: boolean("id").primaryKey().default(true), // una sola fila
    name: text("name").notNull(),
    timezone: text("timezone").notNull().default("UTC"),
    locale: text("locale").notNull().default("es"),
    currency: text("currency").notNull().default("USD"),
    nicheKey: text("niche_key"),
    nichePack: jsonb("niche_pack")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    bookingPolicy: jsonb("booking_policy")
      .$type<BookingPolicy>()
      .notNull()
      .default(DEFAULT_BOOKING_POLICY),
    brandColor: text("brand_color").default("#2563eb"),
    logoUrl: text("logo_url"),
    setupCompletedAt: tstz("setup_completed_at"),
    /** Último "latido" del cron (/api/cron/tick). Lo muestra "Estado del sistema". */
    lastTickAt: tstz("last_tick_at"),
    createdAt: createdAt(),
  },
  (t) => [check("business_settings_single_row", sql`${t.id}`)],
);

export const staff = pgTable(
  "staff",
  {
    id: pk(),
    authUserId: text("auth_user_id")
      .notNull()
      .unique()
      .references(() => authUser.id, { onDelete: "cascade" }), // id de better-auth
    fullName: text("full_name").notNull(),
    role: text("role").$type<StaffRole>().notNull().default("staff"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [check("staff_role_check", oneOf(t.role, STAFF_ROLES))],
);

export const channelConnections = pgTable(
  "channel_connections",
  {
    id: pk(),
    provider: text("provider").$type<(typeof CHANNEL_PROVIDERS)[number]>().notNull(),
    channel: text("channel").notNull().default("whatsapp"),
    displayName: text("display_name"),
    /** AES-256-GCM con ENCRYPTION_KEY (que vive solo en variables de entorno). */
    credentialsEncrypted: text("credentials_encrypted").notNull(),
    webhookSecretEncrypted: text("webhook_secret_encrypted"),
    /** Datos NO secretos: id de cuenta, plantilla de recordatorio… */
    settings: jsonb("settings").$type<ConnectionSettings>().notNull().default({}),
    lastError: text("last_error"),
    status: text("status")
      .$type<(typeof CONNECTION_STATUSES)[number]>()
      .notNull()
      .default("pending"),
    createdAt: createdAt(),
  },
  (t) => [
    check("channel_connections_provider_check", oneOf(t.provider, CHANNEL_PROVIDERS)),
    check("channel_connections_status_check", oneOf(t.status, CONNECTION_STATUSES)),
  ],
);

/* ═════════════════════════ AGENDA ═════════════════════════ */

/** Quién o qué se agenda: un profesional, una sala, un equipo. */
export const resources = pgTable(
  "resources",
  {
    id: pk(),
    name: text("name").notNull(),
    kind: text("kind")
      .$type<(typeof RESOURCE_KINDS)[number]>()
      .notNull()
      .default("person"),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "set null" }),
    color: text("color"),
    active: boolean("active").notNull().default(true),
    position: integer("position").notNull().default(0),
  },
  (t) => [check("resources_kind_check", oneOf(t.kind, RESOURCE_KINDS))],
);

export const services = pgTable(
  "services",
  {
    id: pk(),
    name: text("name").notNull(),
    description: text("description"),
    durationMin: integer("duration_min").notNull(),
    bufferMin: integer("buffer_min").notNull().default(0),
    priceCents: integer("price_cents"),
    active: boolean("active").notNull().default(true),
    bookableByAgent: boolean("bookable_by_agent").notNull().default(true),
    position: integer("position").notNull().default(0),
  },
  (t) => [
    check("services_duration_check", sql`${t.durationMin} between 5 and 480`),
    check("services_buffer_check", sql`${t.bufferMin} >= 0`),
    check("services_price_check", sql`${t.priceCents} >= 0`),
  ],
);

export const resourceServices = pgTable(
  "resource_services",
  {
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
  },
  (t) => [unique("resource_services_pk").on(t.resourceId, t.serviceId)],
);

/** Horario semanal, en hora local del negocio. */
export const availabilityRules = pgTable(
  "availability_rules",
  {
    id: pk(),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(), // 0 = domingo
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
  },
  (t) => [
    check("availability_weekday_check", sql`${t.weekday} between 0 and 6`),
    check("availability_range_check", sql`${t.endTime} > ${t.startTime}`),
    index("availability_resource_idx").on(t.resourceId),
  ],
);

/** Feriados, vacaciones y bloqueos. `resource_id` nulo = todo el negocio. */
export const timeOff = pgTable(
  "time_off",
  {
    id: pk(),
    resourceId: uuid("resource_id").references(() => resources.id, {
      onDelete: "cascade",
    }),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    reason: text("reason"),
  },
  (t) => [check("time_off_range_check", sql`${t.endsAt} > ${t.startsAt}`)],
);

/* ═════════════════════════ CONTACTOS ═════════════════════════ */

export const pipelineStages = pgTable(
  "pipeline_stages",
  {
    id: pk(),
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    kind: text("kind").$type<StageKind>().notNull().default("open"),
    position: integer("position").notNull(),
    color: text("color"),
  },
  (t) => [check("pipeline_stages_kind_check", oneOf(t.kind, STAGE_KINDS))],
);

export const contacts = pgTable(
  "contacts",
  {
    id: pk(),
    fullName: text("full_name"),
    phone: text("phone").unique(), // E.164, p. ej. +51999888777
    email: text("email"),
    /** "AAAA-MM-DD", sin hora ni zona. */
    birthDate: date("birth_date", { mode: "string" }),
    source: text("source").$type<ContactSource>().notNull().default("manual"),
    stageId: uuid("stage_id").references(() => pipelineStages.id, {
      onDelete: "set null",
    }),
    assignedTo: uuid("assigned_to").references(() => staff.id, {
      onDelete: "set null",
    }),
    /** Validado contra los `custom_fields` del paquete de nicho. */
    customFields: jsonb("custom_fields")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    aiSummary: text("ai_summary"),
    notes: text("notes"),
    agentEnabled: boolean("agent_enabled").notNull().default(true),
    needsHuman: boolean("needs_human").notNull().default(false),
    optedOut: boolean("opted_out").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("contacts_source_check", oneOf(t.source, CONTACT_SOURCES)),
    index("contacts_stage_idx").on(t.stageId),
  ],
);

export const activities = pgTable(
  "activities",
  {
    id: pk(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    kind: text("kind").$type<(typeof ACTIVITY_KINDS)[number]>().notNull(),
    body: text("body"),
    dueAt: tstz("due_at"),
    doneAt: tstz("done_at"),
    /** 'agent' | 'system' | id de un miembro del equipo. */
    actor: text("actor").notNull().default("system"),
    createdAt: createdAt(),
  },
  (t) => [
    check("activities_kind_check", oneOf(t.kind, ACTIVITY_KINDS)),
    index("activities_contact_idx").on(t.contactId, t.createdAt),
  ],
);

/* ═════════════════════════ CONVERSACIONES ═════════════════════════ */

export const conversations = pgTable(
  "conversations",
  {
    id: pk(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    channel: text("channel").$type<Channel>().notNull(),
    provider: text("provider").$type<ConversationProvider>().notNull(),
    externalId: text("external_id"),
    status: text("status")
      .$type<(typeof CONVERSATION_STATUSES)[number]>()
      .notNull()
      .default("open"),
    agentState: text("agent_state").$type<AgentState>().notNull().default("active"),
    handoffReason: text("handoff_reason"),
    /** Inicio de la ventana de 24 h de WhatsApp. */
    lastInboundAt: tstz("last_inbound_at"),
    lastMessageAt: tstz("last_message_at"),
    unreadCount: integer("unread_count").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    check("conversations_channel_check", oneOf(t.channel, CHANNELS)),
    check("conversations_provider_check", oneOf(t.provider, CONVERSATION_PROVIDERS)),
    check("conversations_status_check", oneOf(t.status, CONVERSATION_STATUSES)),
    check("conversations_agent_state_check", oneOf(t.agentState, AGENT_STATES)),
    unique("conversations_provider_external_unique").on(t.provider, t.externalId),
    index("conversations_contact_idx").on(t.contactId),
    index("conversations_last_message_idx").on(t.lastMessageAt),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: pk(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    direction: text("direction").$type<(typeof MESSAGE_DIRECTIONS)[number]>().notNull(),
    sender: text("sender").$type<MessageSender>().notNull(),
    senderStaffId: uuid("sender_staff_id").references(() => staff.id, {
      onDelete: "set null",
    }),
    body: text("body"),
    media: jsonb("media").$type<MessageMedia>(),
    externalId: text("external_id"),
    status: text("status")
      .$type<(typeof MESSAGE_STATUSES)[number]>()
      .notNull()
      .default("sent"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    check("messages_direction_check", oneOf(t.direction, MESSAGE_DIRECTIONS)),
    check("messages_sender_check", oneOf(t.sender, MESSAGE_SENDERS)),
    check("messages_status_check", oneOf(t.status, MESSAGE_STATUSES)),
    // Un mismo mensaje del proveedor se guarda una sola vez.
    unique("messages_conversation_external_unique").on(t.conversationId, t.externalId),
    index("messages_conversation_created_idx").on(t.conversationId, t.createdAt),
  ],
);

/** Citas. La restricción anti-solapamiento está en drizzle/0001_constraints.sql. */
export const appointments = pgTable(
  "appointments",
  {
    id: pk(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id),
    startsAt: tstz("starts_at").notNull(),
    /** Inicio + duración del servicio (el buffer se suma al calcular horarios libres). */
    endsAt: tstz("ends_at").notNull(),
    status: text("status").$type<AppointmentStatus>().notNull().default("scheduled"),
    source: text("source").$type<AppointmentSource>().notNull(),
    notes: text("notes"),
    cancelReason: text("cancel_reason"),
    reminder24hSentAt: tstz("reminder_24h_sent_at"),
    reminder2hSentAt: tstz("reminder_2h_sent_at"),
    createdBy: uuid("created_by").references(() => staff.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("appointments_range_check", sql`${t.endsAt} > ${t.startsAt}`),
    check("appointments_status_check", oneOf(t.status, APPOINTMENT_STATUSES)),
    check("appointments_source_check", oneOf(t.source, APPOINTMENT_SOURCES)),
    index("appointments_starts_idx").on(t.startsAt),
    index("appointments_contact_idx").on(t.contactId),
  ],
);

/** Horarios que el agente ofreció. Solo se puede reservar uno de estos. */
export const slotOffers = pgTable(
  "slot_offers",
  {
    id: pk(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    expiresAt: tstz("expires_at").notNull(),
    usedAt: tstz("used_at"),
    createdAt: createdAt(),
  },
  (t) => [index("slot_offers_conversation_idx").on(t.conversationId)],
);

/** Idempotencia y depuración de webhooks. */
export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: pk(),
    provider: text("provider").notNull(),
    externalId: text("external_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    receivedAt: tstz("received_at").notNull().defaultNow(),
    processedAt: tstz("processed_at"),
    error: text("error"),
  },
  (t) => [unique("webhook_events_provider_external_unique").on(t.provider, t.externalId)],
);

/* ═════════════════════════ AGENTE ═════════════════════════ */

export const agentConfig = pgTable(
  "agent_config",
  {
    id: boolean("id").primaryKey().default(true), // una sola fila
    enabled: boolean("enabled").notNull().default(false),
    name: text("name").notNull().default("Asistente"),
    tone: text("tone"),
    instructions: text("instructions").notNull().default(""),
    disclaimers: text("disclaimers")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    greeting: text("greeting"),
    handoffMessage: text("handoff_message"),
    /** Lo elige el asistente de instalación según el proveedor de IA. */
    model: text("model").notNull().default(""),
    maxToolRounds: smallint("max_tool_rounds").notNull().default(6),
    debounceSeconds: smallint("debounce_seconds").notNull().default(6),
    /** Tope diario de gasto en IA (centavos). */
    dailyBudgetCents: integer("daily_budget_cents").notNull().default(200),
    /** Clave de la API de IA cifrada con ENCRYPTION_KEY (alternativa a la variable LLM_API_KEY). */
    llmApiKeyEncrypted: text("llm_api_key_encrypted"),
    /** URL de la API compatible con OpenAI. Vacío = LLM_BASE_URL u OpenRouter. */
    llmBaseUrl: text("llm_base_url"),
    /** Precio del modelo (USD por millón de tokens) para estimar el gasto si el proveedor no lo informa. */
    llmPriceInPerM: numeric("llm_price_in_per_m", { precision: 12, scale: 6 }),
    llmPriceOutPerM: numeric("llm_price_out_per_m", { precision: 12, scale: 6 }),
  },
  (t) => [check("agent_config_single_row", sql`${t.id}`)],
);

export const knowledgeEntries = pgTable("knowledge_entries", {
  id: pk(),
  category: text("category"),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

/** Documentos y tablas de la base de conocimiento, ya convertidos a texto. */
export const knowledgeDocuments = pgTable(
  "knowledge_documents",
  {
    id: pk(),
    kind: text("kind").$type<(typeof KNOWLEDGE_KINDS)[number]>().notNull(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    /** Solo tablas: filas con la primera como títulos, para mostrarlas. */
    rows: jsonb("rows").$type<string[][]>(),
    filename: text("filename"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [check("knowledge_documents_kind_check", oneOf(t.kind, KNOWLEDGE_KINDS))],
);

/** Cola mínima en Postgres. */
export const agentJobs = pgTable(
  "agent_jobs",
  {
    id: pk(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    status: text("status").$type<JobStatus>().notNull().default("pending"),
    runAfter: tstz("run_after").notNull(),
    attempts: smallint("attempts").notNull().default(0),
    lockedAt: tstz("locked_at"),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("agent_jobs_status_check", oneOf(t.status, JOB_STATUSES)),
    // Un solo job pendiente por conversación: agrupa ráfagas de mensajes (debounce).
    uniqueIndex("one_pending_job_per_conversation")
      .on(t.conversationId)
      .where(sql`${t.status} = 'pending'`),
    index("agent_jobs_due_idx").on(t.status, t.runAfter),
  ],
);

/** Auditoría de cada turno del agente + control de gasto. */
export const agentRuns = pgTable(
  "agent_runs",
  {
    id: pk(),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    jobId: uuid("job_id").references(() => agentJobs.id, { onDelete: "set null" }),
    model: text("model").notNull(),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    costCents: numeric("cost_cents", { precision: 10, scale: 4 })
      .notNull()
      .default("0"),
    toolCalls: jsonb("tool_calls").$type<unknown[]>().notNull().default([]),
    outcome: text("outcome").$type<(typeof RUN_OUTCOMES)[number]>(),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    check("agent_runs_outcome_check", oneOf(t.outcome, RUN_OUTCOMES)),
    index("agent_runs_created_idx").on(t.createdAt),
  ],
);
