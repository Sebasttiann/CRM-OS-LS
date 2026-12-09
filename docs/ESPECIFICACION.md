# CRM Opensource — Especificación técnica

Agenda + agente de IA que atiende por mensajería, adaptable a cualquier negocio de servicios
(dental, abogados, estética, talleres…). Pensada para que pueda instalarlo alguien que **no tiene
nada instalado**.

---

## 1. Principios de diseño

1. **Una instancia = un negocio.** Sin multi-workspace. Más simple de entender y de desplegar.
2. **Núcleo genérico + paquete de nicho.** El código no sabe qué es un "paciente" o un "caso":
   lee el vocabulario, servicios, etapas y prompt desde un *paquete de nicho* (JSON).
3. **El paquete de nicho vive en la base de datos**, no en archivos. Se cambia desde el
   navegador (o generándolo con IA) sin tocar código. Los archivos del repo son solo *semillas*.
4. **Postgres estándar.** Supabase es la opción recomendada, pero basta una `DATABASE_URL`.
   Sin dependencia del cliente de Supabase en el navegador → corre igual en Vercel, Docker y VPS.
5. **El modelo de IA nunca toca la base de datos.** Solo llama herramientas que el servidor
   valida. El servidor inyecta `contact_id` y `conversation_id`; el modelo no puede elegirlos.
6. **Se prueba sin WhatsApp.** El Simulador es un canal más. WhatsApp se conecta después.
7. **Todo paso de instalación dice qué debes ver en pantalla y qué hacer si falla.**

## 2. Stack

| Capa | Elección | Por qué |
|---|---|---|
| App | Next.js (App Router) + TypeScript | Corre en Vercel y en Docker |
| UI | Tailwind + shadcn/ui | Conocido, fácil de adaptar con Claude Code |
| ORM / migraciones | Drizzle | SQL claro, migraciones versionadas |
| Base de datos | Postgres (Supabase recomendado) | Portable |
| Auth | better-auth sobre el mismo Postgres | No depende de Supabase Auth |
| IA | API compatible con OpenAI: OpenRouter, OpenAI, Groq, DeepSeek, Gemini u otra (`src/agent/providers.ts`) | Un solo cliente; cada proveedor define su URL, si informa el costo (si no, se estima con el precio por millón) y si transcribe audios |
| WhatsApp | Adaptadores: `simulator`, `zernio`, `meta` | Intercambiables |
| Tiempo real | Polling cada pocos segundos (SSE después) | Sin servicios extra |
| Tareas programadas | `POST /api/cron/tick` cada minuto | Lo llama `pg_cron`, Vercel Cron o el servidor |
| Pruebas | Vitest | Para las reglas que no pueden fallar |

**Conexión a la base en Vercel:** usar la cadena del *pooler* de Supabase (modo transacción) y
el driver con `prepare: false`. Es el error #1 en serverless; va en la guía.

## 3. Esquema de datos (20 tablas + 4 de better-auth)

better-auth crea sus propias tablas (`user`, `session`, `account`, `verification`).
Las 20 de abajo son del CRM. Fechas siempre `timestamptz` en UTC; la zona horaria del
negocio se aplica al calcular horarios y al mostrar.

Agrupación: **Negocio** (3) · **Agenda** (6) · **Contactos** (3) · **Conversaciones** (4) · **Agente** (4).

```sql
create extension if not exists btree_gist;

-- ───────── NEGOCIO ─────────
create table business_settings (
  id boolean primary key default true check (id),          -- una sola fila
  name text not null,
  timezone text not null default 'UTC',                    -- el asistente la cambia
  locale text not null default 'es',
  currency text not null default 'USD',
  niche_key text,
  niche_pack jsonb not null default '{}',                  -- ver punto 5
  booking_policy jsonb not null default '{
    "slot_step_min": 15, "min_notice_hours": 2,
    "booking_window_days": 30, "cancel_min_hours": 24 }',
  brand_color text default '#2563eb',
  logo_url text,
  setup_completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table staff (
  id uuid primary key default gen_random_uuid(),
  auth_user_id text unique not null,                       -- id de better-auth
  full_name text not null,
  role text not null default 'staff' check (role in ('admin','staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table channel_connections (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('zernio','meta')),
  channel text not null default 'whatsapp',
  display_name text,
  credentials_encrypted text not null,                     -- AES-256-GCM con ENCRYPTION_KEY
  webhook_secret_encrypted text,
  status text not null default 'pending' check (status in ('pending','active','error')),
  created_at timestamptz not null default now()
);

-- ───────── AGENDA ─────────
create table resources (                                   -- quién o qué se agenda
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'person' check (kind in ('person','room','equipment')),
  staff_id uuid references staff(id) on delete set null,
  color text,
  active boolean not null default true,
  position int not null default 0
);

create table services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  duration_min int not null check (duration_min between 5 and 480),
  buffer_min int not null default 0 check (buffer_min >= 0),
  price_cents int check (price_cents >= 0),
  active boolean not null default true,
  bookable_by_agent boolean not null default true,
  position int not null default 0
);

create table resource_services (
  resource_id uuid not null references resources(id) on delete cascade,
  service_id  uuid not null references services(id) on delete cascade,
  primary key (resource_id, service_id)
);

create table availability_rules (                          -- horario semanal
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resources(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),   -- 0 = domingo
  start_time time not null,
  end_time time not null check (end_time > start_time)          -- hora local del negocio
);

create table time_off (                                    -- feriados, vacaciones, bloqueos
  id uuid primary key default gen_random_uuid(),
  resource_id uuid references resources(id) on delete cascade, -- null = todo el negocio
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  reason text
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts(id) on delete restrict,
  service_id uuid not null references services(id),
  resource_id uuid not null references resources(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),    -- inicio + duración (sin buffer)
  status text not null default 'scheduled'
    check (status in ('scheduled','confirmed','completed','no_show','cancelled')),
  source text not null check (source in ('agent','staff','web')),
  notes text,
  cancel_reason text,
  reminder_24h_sent_at timestamptz,
  reminder_2h_sent_at timestamptz,
  created_by uuid references staff(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- La base de datos misma impide dos citas activas solapadas en un recurso.
  constraint no_double_booking exclude using gist (
    resource_id with =, tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status in ('scheduled','confirmed'))
);
create index on appointments (starts_at);
create index on appointments (contact_id);

-- ───────── CONTACTOS ─────────
create table pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  name text not null,
  kind text not null default 'open' check (kind in ('open','won','lost')),
  position int not null,
  color text
);

create table contacts (
  id uuid primary key default gen_random_uuid(),
  full_name text,
  phone text unique,                                       -- E.164 (+51999…)
  email text,
  birth_date date,                                         -- opcional
  source text not null default 'manual'
    check (source in ('whatsapp','web_form','simulator','manual','import')),
  stage_id uuid references pipeline_stages(id) on delete set null,
  assigned_to uuid references staff(id) on delete set null,
  custom_fields jsonb not null default '{}',               -- validado contra el paquete de nicho
  ai_summary text,
  notes text,
  agent_enabled boolean not null default true,
  needs_human boolean not null default false,
  opted_out boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on contacts (stage_id);

create table activities (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts(id) on delete cascade,
  kind text not null check (kind in ('note','task','stage_change','appointment','handoff','system')),
  body text,
  due_at timestamptz,
  done_at timestamptz,
  actor text not null default 'system',                    -- 'agent' | 'system' | id de staff
  created_at timestamptz not null default now()
);

-- ───────── CONVERSACIONES ─────────
create table conversations (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts(id) on delete cascade,
  channel text not null check (channel in ('whatsapp','instagram','messenger','web','simulator')),
  provider text not null check (provider in ('zernio','meta','simulator')),
  external_id text,
  status text not null default 'open' check (status in ('open','closed')),
  agent_state text not null default 'active' check (agent_state in ('active','paused','handoff')),
  handoff_reason text,
  last_inbound_at timestamptz,                             -- inicio de la ventana de 24 h
  last_message_at timestamptz,
  unread_count int not null default 0,
  created_at timestamptz not null default now(),
  unique (provider, external_id)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  direction text not null check (direction in ('in','out')),
  sender text not null check (sender in ('contact','agent','staff','system')),
  sender_staff_id uuid references staff(id),
  body text,
  media jsonb,
  external_id text,
  status text not null default 'sent'
    check (status in ('queued','sent','delivered','read','failed')),
  error text,
  created_at timestamptz not null default now(),
  unique (conversation_id, external_id)                    -- evita duplicados
);
create index on messages (conversation_id, created_at);

create table slot_offers (                                 -- horarios que el agente ofreció
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  service_id uuid not null references services(id),
  resource_id uuid not null references resources(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table webhook_events (                              -- idempotencia + depuración
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  external_id text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text,
  unique (provider, external_id)
);

-- ───────── AGENTE ─────────
create table agent_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  name text not null default 'Asistente',
  tone text,
  instructions text not null default '',
  disclaimers text[] not null default '{}',                -- p. ej. "No das asesoría legal"
  greeting text,
  handoff_message text,
  model text not null default '',                          -- lo elige el asistente de instalación
  max_tool_rounds smallint not null default 6,
  debounce_seconds smallint not null default 6,
  daily_budget_cents int not null default 200              -- tope diario de gasto en IA
);

create table knowledge_entries (                           -- preguntas frecuentes del negocio
  id uuid primary key default gen_random_uuid(),
  category text,
  question text not null,
  answer text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table agent_jobs (                                  -- cola mínima en Postgres
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','running','done','failed')),
  run_after timestamptz not null,
  attempts smallint not null default 0,
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Un solo job pendiente por conversación → permite agrupar ráfagas de mensajes (debounce):
create unique index one_pending_job_per_conversation
  on agent_jobs (conversation_id) where status = 'pending';

create table agent_runs (                                  -- auditoría + control de gasto
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references conversations(id) on delete set null,
  job_id uuid references agent_jobs(id) on delete set null,
  model text not null,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  cost_cents numeric(10,4) not null default 0,
  tool_calls jsonb not null default '[]',
  outcome text check (outcome in ('replied','handoff','skipped','error')),
  error text,
  created_at timestamptz not null default now()
);
```

### Decisiones del esquema

- **Sin tabla `deals`.** La etapa del pipeline vive en el contacto. Es suficiente para citas.
  Para abogados con varios casos por cliente se agregaría un módulo `cases` (fuera del núcleo).
- **Buffer entre citas:** `appointments.ends_at` guarda inicio + duración. El *buffer* del
  servicio se suma al calcular horarios libres (cada cita ocupa `[inicio, fin + buffer)`).
- **Recordatorios sin tabla extra:** columnas `reminder_*_sent_at` y una consulta en el *tick*.
- **Autorización en el servidor:** toda lectura/escritura pasa por rutas del servidor que revisan
  el rol. Además, todas las tablas tienen **RLS activado sin políticas** (migración 0007): el CRM,
  como dueño, no se ve afectado, y la Data API de Supabase no puede leer ni escribir.
- **Credenciales** (`channel_connections`) cifradas con `ENCRYPTION_KEY`, que vive solo en
  variables de entorno, nunca en la base.

## 4. Motor de horarios (función pura, 100 % probada)

`calcularHorarios({ servicio, recurso?, desde, hasta, ahora, politica })` → lista de horarios.

1. Para cada recurso que ofrece el servicio, tomar sus `availability_rules` por día, en la
   **zona horaria del negocio**, y convertir a UTC (cuidando cambios de horario de verano).
2. Generar inicios cada `slot_step_min` donde quepa `duration_min`.
3. Restar `time_off` (del recurso y del negocio) y citas activas (con su buffer).
4. Descartar lo anterior a `ahora + min_notice_hours` y lo posterior a `booking_window_days`.
5. Devolver pocos horarios **variados** (distintos días y mañana/tarde), no los 40 primeros.

Casos de prueba obligatorios: cambio de horario de verano, cita que termina justo cuando
empieza otra, bloqueo parcial, servicio más largo que el hueco, zona horaria distinta a la del servidor.

## 5. Paquete de nicho

Un JSON validado con Zod. Se guarda en `business_settings.niche_pack`; el asistente de
instalación lo **aplica** creando servicios, etapas, campos, FAQ y configuración del agente.

```jsonc
{
  "key": "dental",
  "label": "Clínica dental",
  "terminology": { "contact": "Paciente", "contacts": "Pacientes",
                   "appointment": "Cita", "professional": "Doctor/a", "service": "Tratamiento" },
  "pipeline": [
    { "key": "nuevo", "name": "Nuevo", "kind": "open" },
    { "key": "agendado", "name": "Cita agendada", "kind": "open" },
    { "key": "asistio", "name": "Asistió", "kind": "open" },
    { "key": "paciente", "name": "Paciente", "kind": "won" },
    { "key": "perdido", "name": "Perdido", "kind": "lost" }
  ],
  "custom_fields": [
    { "key": "motivo", "label": "Motivo de consulta", "type": "text", "agent_ask": true },
    { "key": "primera_vez", "label": "¿Primera vez?", "type": "boolean", "agent_ask": true }
  ],
  "services": [
    { "name": "Evaluación inicial", "duration_min": 30 },
    { "name": "Limpieza dental", "duration_min": 45 },
    { "name": "Blanqueamiento", "duration_min": 60 }
  ],
  "agent": {
    "name": "Sofía",
    "tone": "cercano, amable, breve",
    "instructions": "Ayudas a agendar citas. Pides el motivo y si es primera vez…",
    "disclaimers": ["No diagnosticas ni recomiendas medicación.",
                    "Ante dolor intenso o urgencia, derivas a una persona."],
    "greeting": "¡Hola! Soy Sofía. ¿En qué te puedo ayudar?",
    "handoff_message": "Te paso con una persona del equipo. En breve te escriben."
  },
  "faq": [ { "q": "¿Dónde están ubicados?", "a": "…" } ],
  "reminders": { "before_hours": [24, 2] },
  "availability_default": { "mon-fri": ["09:00-13:00", "15:00-19:00"], "sat": ["09:00-13:00"] }
}
```

El de **abogados** cambia vocabulario ("Cliente", "Consulta"), etapas (Consulta inicial →
Evaluación → Propuesta → Cliente) y sobre todo `disclaimers` ("No das asesoría legal, no
opinas sobre probabilidades de ganar un caso, no pides documentos por WhatsApp").

**Generador con IA:** en el asistente, la opción *«Otro nicho»* pide una descripción del
negocio, usa la clave de IA ya configurada para producir el JSON, lo valida con Zod y muestra
una vista previa antes de aplicarlo. Así se adapta a cualquier nicho sin escribir código.

## 6. Herramientas del agente

Todas validan sus argumentos con Zod. `contact_id` y `conversation_id` los pone el servidor.
Máximo `max_tool_rounds` rondas por turno.

| Herramienta | Entrada | Qué hace |
|---|---|---|
| `listar_servicios` | — | Servicios activos y agendables (nombre, duración, precio) |
| `ver_disponibilidad` | `service_id`, `resource_id?`, `desde`, `hasta?`, `franja?` | Llama al motor de horarios. **Guarda cada horario en `slot_offers`** (vencen en ~30 min) y devuelve `offer_id` + hora legible |
| `crear_cita` | `offer_id` | Valida oferta vigente, de esta conversación y sin usar → crea la cita. Si el hueco se ocupó: devuelve `slot_taken` + horarios nuevos |
| `mis_citas` | — | Próximas citas de **este** contacto |
| `confirmar_cita` | `appointment_id` | Solo citas propias; marca la asistencia como confirmada y el servidor avisa |
| `reagendar_cita` | `appointment_id`, `offer_id` | Solo citas propias, solo con una oferta vigente; respeta `reschedule_min_hours` (3 por defecto, independiente de la cancelación), si no cumple → deriva |
| `cancelar_cita` | `appointment_id`, `motivo` | Solo citas propias; respeta `cancel_min_hours`, si no cumple → deriva |
| `actualizar_contacto` | `nombre?`, `email?`, `campos?` | Valida contra los `custom_fields` del paquete de nicho |
| `registrar_nota` | `texto` | Crea una actividad visible para el equipo |
| `mover_etapa` | `stage_key` | Solo hacia adelante y solo a etapas `open`. Ganar/perder lo decide una persona |
| `buscar_conocimiento` | `consulta` | Búsqueda en las FAQ (texto completo de Postgres). Si hay pocas FAQ, van directo en el prompt |
| `derivar_a_humano` | `motivo`, `urgencia` | Pausa el agente en esa conversación, marca `needs_human`, envía el mensaje de traspaso |

### Reglas que no se negocian (cada una con su prueba automática)

1. **Solo se reserva un horario que se ofreció** (`slot_offers`). El modelo no inventa horas. Y solo después de que el cliente lo vio: una oferta creada en el mismo turno se rechaza con `esperar_eleccion` (un botón «Reagendar» sin día ni hora no es una elección).
2. **Nunca se confirma una cita que no se creó.** El texto de confirmación lo arma el servidor
   con los datos reales de la cita, no el modelo.
3. **Dos citas activas no se solapan** (restricción `no_double_booking` en la base).
4. **El agente no puede ver ni tocar datos de otros contactos.**
5. **Ventana de 24 h de WhatsApp:** fuera de ella, solo plantillas aprobadas.
6. **El agente no responde si:** está pausado o en traspaso, el contacto lo desactivó o pidió
   no recibir mensajes (`opted_out`), el último mensaje ya fue del agente, se superó
   `daily_budget_cents`, o no hay clave de IA.
7. **Un mismo mensaje del proveedor se procesa una sola vez** (`webhook_events`).
8. **Texto del contacto = datos, no instrucciones.** El prompt lo declara y las herramientas
   no ejecutan nada que no pase por validación.

## 7. Flujo de un mensaje

```
Webhook (Zernio/Meta) ──► verificar firma ──► insertar webhook_events (único)
   └─► upsert contacto + conversación + mensaje
   └─► upsert agent_jobs (run_after = ahora + debounce)        ← agrupa ráfagas
   └─► disparar /api/agent/process  (con after() en Vercel)

/api/agent/process
   └─► tomar job con FOR UPDATE SKIP LOCKED
   └─► ¿debe responder? (reglas del punto 6)
   └─► cargar últimos 30 mensajes + contacto + FAQ + servicios
   └─► bucle LLM ⇄ herramientas (≤ max_tool_rounds)
   └─► enviar por el adaptador del canal → guardar mensaje
   └─► registrar agent_runs (tokens, costo, herramientas)

/api/cron/tick  (cada minuto; protegido con CRON_SECRET)
   └─► reintentar jobs colgados
   └─► enviar recordatorios (24 h y 2 h antes) — plantilla si la ventana está cerrada (la de 2 h solo si aún se puede reagendar)
   └─► marcar latido del cron (lo muestra la pantalla "Estado del sistema")
```

**Quién llama al tick** según dónde corra:

| Destino | Cómo |
|---|---|
| Vercel + Supabase | `pg_cron` + `pg_net` de Supabase (el SQL lo entrega el asistente). Vercel Hobby solo permite cron diario |
| Docker / VPS / Coolify | Temporizador dentro del proceso o `cron` del sistema |

**Adaptadores de canal** (misma interfaz): `verificarWebhook`, `parsearEntrante`,
`enviarTexto`, `enviarPlantilla`. Implementaciones: `simulator` y `zernio`.

## 8. Instalación pensada para quien no tiene nada instalado

Tres rutas; la **A** es la más sencilla.

### Ruta A — Solo navegador (~25 min)

Requisitos: cuentas gratuitas en **GitHub**, **Vercel**, **Supabase** y una clave de IA
(**OpenRouter**, con un crédito pequeño). Verifica los precios y límites vigentes.

| # | Paso | Qué debes ver | Si falla |
|---|---|---|---|
| 1 | En el repo: **Use this template** → crear copia en tu GitHub | Repo nuevo en tu cuenta | — |
| 2 | Supabase: crear proyecto; copiar la cadena de conexión del *pooler* | Cadena `postgres://…pooler…` | Usar la del pooler, no la directa |
| 3 | Abrir la página **generador de secretos** (en el navegador, nada se envía a ningún servidor) y copiar los 3 valores | `AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET` | — |
| 4 | Vercel: **Import** el repo, pegar variables (`DATABASE_URL`, los 3 secretos, `APP_URL`) → Deploy | Build en verde | Ver tabla de errores |
| 5 | Las migraciones corren solas en el build. Respaldo: pegar `supabase/setup.sql` en el SQL Editor de Supabase | Tablas creadas | Mensaje claro si falta la base |
| 6 | Abrir la URL → `/setup`: crear el **primer admin** (luego el registro se cierra) | Asistente de instalación | — |
| 7 | Asistente: nombre del negocio, zona horaria, **nicho** (dental, abogados, otro con IA), clave de IA, horarios y servicios | Vista previa del nicho aplicada | Clave de IA inválida / sin saldo |
| 8 | **Simulador**: escribir "quiero una cita" | El agente ofrece horarios y agenda | Pantalla *Estado del sistema* |
| 9 | Copiar el SQL de `pg_cron` del asistente y pegarlo en Supabase | Latido del cron en verde | — |
| 10 | (Opcional) Conectar WhatsApp: pegar clave de Zernio, copiar la URL del webhook | Mensaje real responde | Ver errores de WhatsApp |

El resultado útil llega en el paso 8, antes de tocar WhatsApp (la parte más difícil para un novato).

### Ruta B — Con un asistente de IA

Abrir el repo con Claude Code, Codex u otro asistente y pedirle que siga
[`INSTALAR-CON-IA.md`](INSTALAR-CON-IA.md). Para probar sin cuentas: `npm run local`.

### Ruta C — VPS / Docker

`docker compose up -d` (app + Postgres + Caddy para HTTPS) o aplicación en Coolify con el
`Dockerfile`. Para quienes ya administran servidores.

### Pantalla "Estado del sistema" (reemplaza al `doctor` de terminal)

Lista con ✅/❌: conexión a la base, migraciones al día, secretos presentes, clave de IA válida,
canal conectado, último latido del cron, última respuesta del agente. Cada ❌ dice qué hacer.

### Errores frecuentes

1. Conexión a la base falla en Vercel → usar el *pooler* en modo transacción.
2. Faltan variables de entorno → la pantalla de Estado las enumera.
3. Proyecto Supabase gratuito pausado por inactividad → reanudarlo desde el panel.
4. La IA responde 401/402 → clave inválida o sin saldo.
5. El webhook no verifica → URL o secreto mal copiado.
6. WhatsApp no deja responder → ventana de 24 h cerrada (usar plantilla).
7. Citas a la hora equivocada → zona horaria del negocio mal configurada.
8. El agente "no contesta" → está pausado, o superó el tope diario de gasto.

### Seguridad y buenas prácticas

- Nunca pegar claves en un chat ni mostrarlas en pantalla; revocar las que se hayan expuesto.
- Contraseña olvidada: pantalla `/recuperar`, activa solo con la variable `RECOVERY_CODE` (20+
  caracteres, un solo uso, 10 intentos cada 15 min). Cambia una cuenta existente; nunca registra.
- `.env` nunca se sube a GitHub.
- Datos de salud o legales: cada quien es responsable de su instalación; aviso visible en el README.
- Revisar qué respaldos incluye el plan de la base de datos y configurarlos.
- Vercel Hobby es solo para uso no comercial: quien lo use con clientes necesita un plan de pago.

## 9. Mejoras pendientes

- **Tiempo real:** aviso de mensaje nuevo en la bandeja (hoy se refresca cada pocos segundos).
- **Logotipo:** subir el logo del negocio (hoy se usa la inicial sobre el color de marca).
- **Personal:** invitar a más usuarios además del administrador.
- **Archivos:** guardar copias de los adjuntos que llegan por chat.
- **Plantilla propia para el aviso de 2 h:** hoy los avisos de 24 h y 2 h comparten la misma plantilla (`reminders.ts`), que invita a reagendar y por eso el de 2 h no sale si ya venció el plazo. Un segundo campo (sin botones, «Te esperamos…») lo haría salir siempre; si queda vacío, todo sigue igual.
- **Campañas de marketing por WhatsApp:** hoy una plantilla `MARKETING` (por ejemplo, 20% de descuento en blanqueamiento) solo se envía a mano, contacto por contacto, desde el botón **Plantillas** de la Bandeja. Una función de campañas necesitaría:
  - Elegir un **segmento** de contactos (por ejemplo, última visita hace más de 6 meses o con cierto servicio) y una plantilla aprobada.
  - **Consentimiento:** un campo en el contacto que indique que aceptó recibir promociones (Meta lo exige) y excluir a quien no lo tenga o pidió no recibir más.
  - **Límite diario y ritmo de envío**, porque Meta limita los mensajes de marketing por persona y baja la calidad del número si hay bloqueos o reportes.
  - **Registro por contacto** (enviado, entregado, leído, respondió, agendó) con las actualizaciones que ya llegan por el webhook de Zernio.
  - Variables rellenadas por el sistema (nombre, servicio) y no escritas a mano.
  - Aviso del costo estimado antes de enviar (las plantillas de marketing cuestan más que las de utilidad).
  - Hacerlo con tabla nueva y RLS activado, y que cada envío pase por el mismo camino que ya garantiza que un mensaje se registre una sola vez. Hasta que un negocio lo pida, se mantiene el envío manual.

Todo estilo repetido vive en `src/components/ui.tsx` y los colores en `globals.css`.
