/**
 * Genera `supabase/setup.sql`: todas las migraciones de ./drizzle en un solo archivo para pegar en
 * el SQL Editor de Supabase (o cualquier Postgres) si las migraciones del build no se pudieron aplicar.
 *
 * Además registra cada migración en `drizzle.__drizzle_migrations` con el mismo hash y fecha que usa
 * Drizzle, así un build posterior (`npm run db:migrate`) sabe que ya están aplicadas y no las repite.
 *
 *   npm run db:setup-sql            → reescribe supabase/setup.sql
 *
 * Una prueba (tests/setup-sql.test.ts) falla si el archivo quedó desactualizado.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const SETUP_SQL_PATH = "supabase/setup.sql";

type Journal = { entries: { tag: string; when: number }[] };

export function buildSetupSql(folder = "./drizzle"): string {
  const journal = JSON.parse(readFileSync(`${folder}/meta/_journal.json`, "utf8")) as Journal;
  const parts: string[] = [
    "-- ─────────────────────────────────────────────────────────────",
    "-- CRM Opensource — instalación manual de la base de datos",
    "-- Archivo GENERADO con `npm run db:setup-sql`. No lo edites a mano.",
    "--",
    "-- Úsalo solo si el despliegue no pudo crear las tablas solo.",
    "-- Supabase: SQL Editor → New query → pega TODO este archivo → Run.",
    "-- Es seguro ejecutarlo una vez en una base vacía. Si las tablas ya existen, fallará sin cambiar nada.",
    "-- ─────────────────────────────────────────────────────────────",
    "",
    "begin;",
    "",
  ];
  const registry: string[] = [];
  for (const entry of journal.entries) {
    const query = readFileSync(`${folder}/${entry.tag}.sql`, "utf8");
    const hash = createHash("sha256").update(query).digest("hex");
    parts.push(`-- ═══ ${entry.tag} ═══`, query.replaceAll("--> statement-breakpoint", "").trimEnd(), "");
    registry.push(`  ('${hash}', ${entry.when})`);
  }
  parts.push(
    "-- ═══ Registro de migraciones (para que Drizzle no las repita) ═══",
    'create schema if not exists "drizzle";',
    'create table if not exists "drizzle"."__drizzle_migrations" (id serial primary key, hash text not null, created_at bigint);',
    `insert into "drizzle"."__drizzle_migrations" ("hash", "created_at") values\n${registry.join(",\n")};`,
    "",
    "commit;",
    "",
  );
  return parts.join("\n");
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/setup-sql.ts");
if (isMain) {
  mkdirSync(dirname(SETUP_SQL_PATH), { recursive: true });
  writeFileSync(SETUP_SQL_PATH, buildSetupSql());
  console.log(`✓ ${SETUP_SQL_PATH} actualizado`);
}
