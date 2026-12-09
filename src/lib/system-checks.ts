/**
 * Comprobaciones de la pantalla "Estado del sistema". Cada una dice qué hacer si falla.
 * Nunca devuelve valores de secretos: solo si están o no.
 */
import { getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { desc } from "drizzle-orm";
import { agentRuns } from "@/db/schema";
import { getAgentSettings, resolveLlmCredentials } from "@/agent/settings";
import { getZernioConnection } from "@/channels/connection";
import { appUrl, isPublicUrl } from "./app-url";
import { isValidTimezone } from "./timezones";

export type CheckLevel = "ok" | "warn" | "error";
export type Check = { id: string; label: string; level: CheckLevel; detail: string; fix?: string };

const expectedTables = (Object.values(schema) as unknown[])
  .filter((v): v is PgTable => is(v, PgTable))
  .map((t) => getTableName(t));

const isLocal = () => process.env.LOCAL_MODE === "1";
const has = (name: string) => Boolean(process.env[name]?.trim());

export async function runSystemChecks(): Promise<Check[]> {
  const checks: Check[] = [];
  const db = getDb();

  // 1. Base de datos
  try {
    await db.execute(sql`select 1`);
    checks.push({ id: "db", label: "Conexión a la base de datos", level: "ok", detail: "Conectada." });
  } catch {
    checks.push({
      id: "db",
      label: "Conexión a la base de datos",
      level: "error",
      detail: "No se pudo conectar.",
      fix: "Revisa DATABASE_URL. En Vercel usa la cadena del pooler (puerto 6543). Si usas Supabase gratis, el proyecto puede estar pausado: reanúdalo desde su panel.",
    });
    return checks; // sin base no tiene sentido seguir
  }

  // 2. Tablas y restricción anti-solapamiento
  try {
    const rows = (await db.execute(
      sql`select table_name from information_schema.tables where table_schema = 'public'`,
    )) as unknown as { table_name: string }[];
    const present = new Set(rows.map((r) => r.table_name));
    const missing = expectedTables.filter((t) => !present.has(t));
    checks.push(
      missing.length === 0
        ? { id: "tables", label: "Migraciones al día", level: "ok", detail: `${expectedTables.length} tablas presentes.` }
        : {
            id: "tables",
            label: "Migraciones al día",
            level: "error",
            detail: `Faltan tablas: ${missing.join(", ")}.`,
            fix: "Ejecuta `npm run db:migrate` (o redespliega: las migraciones corren en el build).",
          },
    );

    const guard = (await db.execute(
      sql`select 1 as ok from pg_constraint where conname = 'no_double_booking'`,
    )) as unknown as unknown[];
    checks.push(
      guard.length > 0
        ? { id: "overlap", label: "Protección contra citas solapadas", level: "ok", detail: "Activa en la base de datos." }
        : {
            id: "overlap",
            label: "Protección contra citas solapadas",
            level: "error",
            detail: "Falta la restricción no_double_booking.",
            fix: "Aplica la migración 0001_constraints.sql (necesita la extensión btree_gist).",
          },
    );
  } catch {
    checks.push({ id: "tables", label: "Migraciones al día", level: "error", detail: "No se pudo leer el catálogo de la base." });
  }

  // 3. Negocio y zona horaria
  try {
    const [business] = await db.select().from(schema.businessSettings).limit(1);
    if (!business) {
      checks.push({ id: "business", label: "Negocio configurado", level: "error", detail: "No hay datos del negocio.", fix: "Completa el asistente en /setup." });
    } else {
      checks.push({
        id: "business",
        label: "Negocio configurado",
        level: business.setupCompletedAt ? "ok" : "warn",
        detail: business.setupCompletedAt ? `${business.name} · nicho ${business.nicheKey}.` : "El asistente no se terminó.",
        fix: business.setupCompletedAt ? undefined : "Termina el asistente en /setup.",
      });
      const tzOk = isValidTimezone(business.timezone);
      checks.push(
        tzOk && business.timezone !== "UTC"
          ? { id: "tz", label: "Zona horaria", level: "ok", detail: business.timezone }
          : {
              id: "tz",
              label: "Zona horaria",
              level: "warn",
              detail: tzOk ? "Está en UTC." : `"${business.timezone}" no es válida.`,
              fix: "Elígela en Ajustes. Si es incorrecta, las citas salen a la hora equivocada.",
            },
      );
    }
  } catch {
    checks.push({ id: "business", label: "Negocio configurado", level: "error", detail: "No se pudo leer." });
  }

  // 4. Secretos y URL (solo si están o no)
  const local = isLocal();
  checks.push(
    local || has("AUTH_SECRET")
      ? { id: "auth-secret", label: "AUTH_SECRET", level: "ok", detail: local ? "Generado automáticamente en modo local." : "Definido." }
      : { id: "auth-secret", label: "AUTH_SECRET", level: "error", detail: "Falta.", fix: "Genera 32+ caracteres aleatorios y ponlos en las variables de entorno. Las sesiones no son seguras sin él." },
  );
  const usedFor = { ENCRYPTION_KEY: "cifrar la clave de IA y la de WhatsApp", CRON_SECRET: "proteger el cron de recordatorios" } as const;
  for (const name of ["ENCRYPTION_KEY", "CRON_SECRET"] as const) {
    checks.push(
      has(name)
        ? { id: name, label: name, level: "ok", detail: "Definido." }
        : {
            id: name,
            label: name,
            level: local ? "ok" : "error",
            detail: local ? "No hace falta en modo local." : `Falta (sirve para ${usedFor[name]}).`,
            fix: local ? undefined : "Genera 32+ caracteres aleatorios (docs/secretos.html), agrégalo a las variables de entorno y vuelve a desplegar.",
          },
    );
  }
  if (has("RECOVERY_CODE")) {
    checks.push({
      id: "recovery",
      label: "RECOVERY_CODE",
      level: "warn",
      detail: "Sigue puesto el código para recuperar la contraseña.",
      fix: "Si ya recuperaste el acceso, borra esa variable y vuelve a desplegar o reiniciar.",
    });
  }
  const url = appUrl();
  checks.push(
    local || isPublicUrl(url)
      ? { id: "app-url", label: "URL pública (APP_URL)", level: "ok", detail: local ? "Modo local." : `${url}${has("APP_URL") ? "" : " (detectada de Vercel)"}` }
      : { id: "app-url", label: "URL pública (APP_URL)", level: "warn", detail: "Apunta a localhost.", fix: "Pon la URL pública de tu app (https://…) en APP_URL. Sin ella, el inicio de sesión puede ser rechazado y WhatsApp no llega." },
  );

  // 5. WhatsApp y cron
  try {
    const wa = await getZernioConnection(db);
    checks.push(
      !wa
        ? { id: "whatsapp", label: "WhatsApp (Zernio)", level: "warn", detail: "Sin conectar. Puedes usar el Simulador mientras tanto.", fix: "Conéctalo en Ajustes → WhatsApp cuando quieras atender mensajes reales." }
        : wa.status === "active"
          ? { id: "whatsapp", label: "WhatsApp (Zernio)", level: "ok", detail: `Conectado: ${["WhatsApp", wa.settings.instagramAccountId && "Instagram", wa.settings.messengerAccountId && "Messenger"].filter(Boolean).join(", ")}.${wa.lastError ? ` ${wa.lastError}` : ""}` }
          : { id: "whatsapp", label: "WhatsApp (Zernio)", level: "error", detail: wa.lastError ?? "La conexión no se pudo verificar.", fix: "Revisa la clave y el Account ID en Ajustes → WhatsApp." },
    );
    const [b] = await db.select({ lastTickAt: schema.businessSettings.lastTickAt }).from(schema.businessSettings).limit(1);
    const age = b?.lastTickAt ? Date.now() - b.lastTickAt.getTime() : null;
    checks.push(
      age !== null && age < 5 * 60_000
        ? { id: "cron", label: "Cron (recordatorios)", level: "ok", detail: `Último latido hace ${Math.max(0, Math.round(age / 1000))} s.` }
        : {
            id: "cron",
            label: "Cron (recordatorios)",
            level: "warn",
            detail: age === null ? "Nunca se ejecutó." : `Último latido hace ${Math.round(age / 60_000)} min.`,
            fix: "Programa una llamada cada minuto a /api/cron/tick con Authorization: Bearer CRON_SECRET. En Supabase, copia el SQL de pg_cron que aparece abajo en esta página. Con Docker o `npm run serve` se hace solo.",
          },
    );
  } catch {
    checks.push({ id: "whatsapp", label: "WhatsApp y cron", level: "error", detail: "No se pudieron leer." });
  }

  // 6. Agente de IA
  try {
    const settings = await getAgentSettings(db);
    const creds = resolveLlmCredentials(settings);
    checks.push(
      creds && settings?.model
        ? { id: "llm", label: "Clave y modelo de IA", level: "ok", detail: `Modelo ${settings.model} (clave ${creds.source === "base" ? "guardada cifrada" : "en LLM_API_KEY"}).` }
        : {
            id: "llm",
            label: "Clave y modelo de IA",
            level: "warn",
            detail: !creds ? "No hay clave de IA." : "Falta el nombre del modelo.",
            fix: "Configúralos en Ajustes → Agente IA y usa “Probar conexión”.",
          },
    );
    checks.push(
      settings?.enabled
        ? { id: "agent", label: "Agente activado", level: "ok", detail: `${settings.name} responde los mensajes nuevos.` }
        : { id: "agent", label: "Agente activado", level: "warn", detail: "Está desactivado: nadie responde automáticamente.", fix: "Actívalo en Ajustes → Agente IA." },
    );
    const [last] = await db.select().from(agentRuns).orderBy(desc(agentRuns.createdAt)).limit(1);
    if (last) {
      checks.push(
        last.outcome === "error"
          ? { id: "agent-last", label: "Última respuesta del agente", level: "error", detail: last.error ?? "Error", fix: "Revisa Ajustes → Agente IA (clave, saldo y modelo)." }
          : { id: "agent-last", label: "Última respuesta del agente", level: "ok", detail: `Sin errores (${last.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC).` },
      );
    }
  } catch {
    checks.push({ id: "llm", label: "Agente de IA", level: "error", detail: "No se pudo leer su configuración." });
  }

  return checks;
}
