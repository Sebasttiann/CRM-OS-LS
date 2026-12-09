-- ─────────────────────────────────────────────────────────────
-- CRM Opensource — instalación manual de la base de datos
-- Archivo GENERADO con `npm run db:setup-sql`. No lo edites a mano.
--
-- Úsalo solo si el despliegue no pudo crear las tablas solo.
-- Supabase: SQL Editor → New query → pega TODO este archivo → Run.
-- Es seguro ejecutarlo una vez en una base vacía. Si las tablas ya existen, fallará sin cambiar nada.
-- ─────────────────────────────────────────────────────────────

begin;

-- ═══ 0000_init ═══
CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"body" text,
	"due_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"actor" text DEFAULT 'system' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activities_kind_check" CHECK ("activities"."kind" in ('note', 'task', 'stage_change', 'appointment', 'handoff', 'system'))
);

CREATE TABLE "agent_config" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"name" text DEFAULT 'Asistente' NOT NULL,
	"tone" text,
	"instructions" text DEFAULT '' NOT NULL,
	"disclaimers" text[] DEFAULT '{}'::text[] NOT NULL,
	"greeting" text,
	"handoff_message" text,
	"model" text DEFAULT '' NOT NULL,
	"max_tool_rounds" smallint DEFAULT 6 NOT NULL,
	"debounce_seconds" smallint DEFAULT 6 NOT NULL,
	"daily_budget_cents" integer DEFAULT 200 NOT NULL,
	CONSTRAINT "agent_config_single_row" CHECK ("agent_config"."id")
);

CREATE TABLE "agent_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"run_after" timestamp with time zone NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"locked_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_jobs_status_check" CHECK ("agent_jobs"."status" in ('pending', 'running', 'done', 'failed'))
);

CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid,
	"job_id" uuid,
	"model" text NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"cost_cents" numeric(10, 4) DEFAULT '0' NOT NULL,
	"tool_calls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"outcome" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_runs_outcome_check" CHECK ("agent_runs"."outcome" in ('replied', 'handoff', 'skipped', 'error'))
);

CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"source" text NOT NULL,
	"notes" text,
	"cancel_reason" text,
	"reminder_24h_sent_at" timestamp with time zone,
	"reminder_2h_sent_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointments_range_check" CHECK ("appointments"."ends_at" > "appointments"."starts_at"),
	CONSTRAINT "appointments_status_check" CHECK ("appointments"."status" in ('scheduled', 'confirmed', 'completed', 'no_show', 'cancelled')),
	CONSTRAINT "appointments_source_check" CHECK ("appointments"."source" in ('agent', 'staff', 'web'))
);

CREATE TABLE "availability_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"resource_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	CONSTRAINT "availability_weekday_check" CHECK ("availability_rules"."weekday" between 0 and 6),
	CONSTRAINT "availability_range_check" CHECK ("availability_rules"."end_time" > "availability_rules"."start_time")
);

CREATE TABLE "business_settings" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"name" text NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"locale" text DEFAULT 'es' NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"niche_key" text,
	"niche_pack" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"booking_policy" jsonb DEFAULT '{"slot_step_min":15,"min_notice_hours":2,"booking_window_days":30,"cancel_min_hours":24}'::jsonb NOT NULL,
	"brand_color" text DEFAULT '#2563eb',
	"logo_url" text,
	"setup_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_settings_single_row" CHECK ("business_settings"."id")
);

CREATE TABLE "channel_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"channel" text DEFAULT 'whatsapp' NOT NULL,
	"display_name" text,
	"credentials_encrypted" text NOT NULL,
	"webhook_secret_encrypted" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "channel_connections_provider_check" CHECK ("channel_connections"."provider" in ('zernio', 'meta')),
	CONSTRAINT "channel_connections_status_check" CHECK ("channel_connections"."status" in ('pending', 'active', 'error'))
);

CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text,
	"phone" text,
	"email" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"stage_id" uuid,
	"assigned_to" uuid,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ai_summary" text,
	"notes" text,
	"agent_enabled" boolean DEFAULT true NOT NULL,
	"needs_human" boolean DEFAULT false NOT NULL,
	"opted_out" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contacts_phone_unique" UNIQUE("phone"),
	CONSTRAINT "contacts_source_check" CHECK ("contacts"."source" in ('whatsapp', 'web_form', 'simulator', 'manual', 'import'))
);

CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"provider" text NOT NULL,
	"external_id" text,
	"status" text DEFAULT 'open' NOT NULL,
	"agent_state" text DEFAULT 'active' NOT NULL,
	"handoff_reason" text,
	"last_inbound_at" timestamp with time zone,
	"last_message_at" timestamp with time zone,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_provider_external_unique" UNIQUE("provider","external_id"),
	CONSTRAINT "conversations_channel_check" CHECK ("conversations"."channel" in ('whatsapp', 'instagram', 'messenger', 'web', 'simulator')),
	CONSTRAINT "conversations_provider_check" CHECK ("conversations"."provider" in ('zernio', 'meta', 'simulator')),
	CONSTRAINT "conversations_status_check" CHECK ("conversations"."status" in ('open', 'closed')),
	CONSTRAINT "conversations_agent_state_check" CHECK ("conversations"."agent_state" in ('active', 'paused', 'handoff'))
);

CREATE TABLE "knowledge_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" text,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"sender" text NOT NULL,
	"sender_staff_id" uuid,
	"body" text,
	"media" jsonb,
	"external_id" text,
	"status" text DEFAULT 'sent' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_conversation_external_unique" UNIQUE("conversation_id","external_id"),
	CONSTRAINT "messages_direction_check" CHECK ("messages"."direction" in ('in', 'out')),
	CONSTRAINT "messages_sender_check" CHECK ("messages"."sender" in ('contact', 'agent', 'staff', 'system')),
	CONSTRAINT "messages_status_check" CHECK ("messages"."status" in ('queued', 'sent', 'delivered', 'read', 'failed'))
);

CREATE TABLE "pipeline_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'open' NOT NULL,
	"position" integer NOT NULL,
	"color" text,
	CONSTRAINT "pipeline_stages_key_unique" UNIQUE("key"),
	CONSTRAINT "pipeline_stages_kind_check" CHECK ("pipeline_stages"."kind" in ('open', 'won', 'lost'))
);

CREATE TABLE "resource_services" (
	"resource_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	CONSTRAINT "resource_services_pk" UNIQUE("resource_id","service_id")
);

CREATE TABLE "resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'person' NOT NULL,
	"staff_id" uuid,
	"color" text,
	"active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "resources_kind_check" CHECK ("resources"."kind" in ('person', 'room', 'equipment'))
);

CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"duration_min" integer NOT NULL,
	"buffer_min" integer DEFAULT 0 NOT NULL,
	"price_cents" integer,
	"active" boolean DEFAULT true NOT NULL,
	"bookable_by_agent" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "services_duration_check" CHECK ("services"."duration_min" between 5 and 480),
	CONSTRAINT "services_buffer_check" CHECK ("services"."buffer_min" >= 0),
	CONSTRAINT "services_price_check" CHECK ("services"."price_cents" >= 0)
);

CREATE TABLE "slot_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "staff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_user_id" text NOT NULL,
	"full_name" text NOT NULL,
	"role" text DEFAULT 'staff' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_auth_user_id_unique" UNIQUE("auth_user_id"),
	CONSTRAINT "staff_role_check" CHECK ("staff"."role" in ('admin', 'staff'))
);

CREATE TABLE "time_off" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"resource_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"reason" text,
	CONSTRAINT "time_off_range_check" CHECK ("time_off"."ends_at" > "time_off"."starts_at")
);

CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"external_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"error" text,
	CONSTRAINT "webhook_events_provider_external_unique" UNIQUE("provider","external_id")
);

ALTER TABLE "activities" ADD CONSTRAINT "activities_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "agent_jobs" ADD CONSTRAINT "agent_jobs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_job_id_agent_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."agent_jobs"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."resources"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_created_by_staff_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."resources"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_stage_id_pipeline_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."pipeline_stages"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_assigned_to_staff_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_staff_id_staff_id_fk" FOREIGN KEY ("sender_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "resource_services" ADD CONSTRAINT "resource_services_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."resources"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "resource_services" ADD CONSTRAINT "resource_services_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "resources" ADD CONSTRAINT "resources_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "slot_offers" ADD CONSTRAINT "slot_offers_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "slot_offers" ADD CONSTRAINT "slot_offers_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "slot_offers" ADD CONSTRAINT "slot_offers_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."resources"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."resources"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "activities_contact_idx" ON "activities" USING btree ("contact_id","created_at");
CREATE UNIQUE INDEX "one_pending_job_per_conversation" ON "agent_jobs" USING btree ("conversation_id") WHERE "agent_jobs"."status" = 'pending';
CREATE INDEX "agent_jobs_due_idx" ON "agent_jobs" USING btree ("status","run_after");
CREATE INDEX "agent_runs_created_idx" ON "agent_runs" USING btree ("created_at");
CREATE INDEX "appointments_starts_idx" ON "appointments" USING btree ("starts_at");
CREATE INDEX "appointments_contact_idx" ON "appointments" USING btree ("contact_id");
CREATE INDEX "availability_resource_idx" ON "availability_rules" USING btree ("resource_id");
CREATE INDEX "contacts_stage_idx" ON "contacts" USING btree ("stage_id");
CREATE INDEX "conversations_contact_idx" ON "conversations" USING btree ("contact_id");
CREATE INDEX "conversations_last_message_idx" ON "conversations" USING btree ("last_message_at");
CREATE INDEX "messages_conversation_created_idx" ON "messages" USING btree ("conversation_id","created_at");
CREATE INDEX "slot_offers_conversation_idx" ON "slot_offers" USING btree ("conversation_id");

-- ═══ 0001_constraints ═══
-- Reglas que Drizzle no expresa. Escritas a mano; ver docs/ESPECIFICACION.md (punto 3).

-- Necesaria para combinar "=" (uuid) con "&&" (rangos) en una misma restricción.
CREATE EXTENSION IF NOT EXISTS btree_gist;


-- La base de datos misma impide dos citas activas solapadas en el mismo recurso.
-- Rango [inicio, fin): una cita que termina a las 10:00 y otra que empieza a las 10:00 NO chocan.
ALTER TABLE "appointments"
  ADD CONSTRAINT "no_double_booking"
  EXCLUDE USING gist (
    "resource_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  )
  WHERE ("status" IN ('scheduled', 'confirmed'));

-- ═══ 0002_auth ═══
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);

CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);

CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");
ALTER TABLE "staff" ADD CONSTRAINT "staff_auth_user_id_user_id_fk" FOREIGN KEY ("auth_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;

-- ═══ 0003_agent_llm ═══
ALTER TABLE "agent_config" ADD COLUMN "llm_api_key_encrypted" text;
ALTER TABLE "agent_config" ADD COLUMN "llm_base_url" text;

-- ═══ 0004_whatsapp ═══
ALTER TABLE "business_settings" ADD COLUMN "last_tick_at" timestamp with time zone;
ALTER TABLE "channel_connections" ADD COLUMN "settings" jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE "channel_connections" ADD COLUMN "last_error" text;

-- ═══ 0005_contact_birth_date ═══
ALTER TABLE "contacts" ADD COLUMN "birth_date" date;

-- ═══ 0006_married_wong ═══
CREATE TABLE "knowledge_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"rows" jsonb,
	"filename" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_documents_kind_check" CHECK ("knowledge_documents"."kind" in ('text', 'file', 'table'))
);

-- ═══ 0007_row_level_security ═══
-- Seguridad: RLS activado y SIN políticas en todas las tablas. El CRM se conecta como dueño de las
-- tablas, que no está sujeto a RLS. Cualquier otro rol (p. ej. la Data API de Supabase con la clave
-- pública) no puede leer ni escribir filas.
ALTER TABLE "account" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "activities" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "agent_config" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "agent_jobs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "agent_runs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "appointments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "availability_rules" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "business_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "channel_connections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "contacts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "knowledge_documents" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "knowledge_entries" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "pipeline_stages" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "resource_services" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "resources" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "services" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "session" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "slot_offers" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "staff" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "time_off" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "verification" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "webhook_events" ENABLE ROW LEVEL SECURITY;

-- ═══ 0008_agent_model_prices ═══
ALTER TABLE "agent_config" ADD COLUMN "llm_price_in_per_m" numeric(12, 6);
ALTER TABLE "agent_config" ADD COLUMN "llm_price_out_per_m" numeric(12, 6);

-- ═══ Registro de migraciones (para que Drizzle no las repita) ═══
create schema if not exists "drizzle";
create table if not exists "drizzle"."__drizzle_migrations" (id serial primary key, hash text not null, created_at bigint);
insert into "drizzle"."__drizzle_migrations" ("hash", "created_at") values
  ('dceddaa77aa28f876208f77d19591a78ae749245d4a3b736331fe81d40587e15', 1795527447022),
  ('214829a4f973a900a4f9b9f0818edee0ab426210ed8b4c7bb2c3a762a6007e9a', 1795527452496),
  ('caaf73249996269873e340890c50086494bbf6df4c448794165596589d69b132', 1795532718512),
  ('a6d5c9d1efa3c08823484cc1bcd9220debc1fed18574232a68907cb5cadbf975', 1795542335419),
  ('c54a315ec56ef30a8b6fe91c18142aec777b418edcdde90e053510b8cebb5723', 1795546381049),
  ('323a19e0b8d6b655830fde00b342695e90c8fff0d47ca1c5797d002455f14c87', 1795632756257),
  ('dc9f20cbbcf7ed629a217dcefb1015f7aa0c6a61b5dbbadb7bd2a792f6b312fc', 1795724476453),
  ('8f72c6db68650806107fcf8028d03604451b05c8fcefc594a05eab73ca8ee6ef', 1795740818363),
  ('79912ee43c5c41d25f966f109916fe87095bad69f50e3b91dc349f0ae3b154f5', 1796796052642);

commit;
