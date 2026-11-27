/**
 * Conexión a Postgres. Funciona igual con Supabase, un Postgres propio o el modo local.
 *
 * Solo para uso en el servidor: nunca importar desde componentes de cliente.
 * Con el pooler de Supabase (modo transacción) hay que desactivar los prepared
 * statements — por eso `prepare: false`.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema";

/** Cualquier base Drizzle sobre Postgres (postgres-js en producción, PGlite en pruebas). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** ¿La cadena apunta al pooler de Supabase (Supavisor)? Host `*.pooler.supabase.com` o puerto 6543. */
export function isSupabasePooler(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname.endsWith("pooler.supabase.com") || u.port === "6543";
  } catch {
    return false;
  }
}

/**
 * Ajustes de `postgres.js` que dependen de dónde corre la base.
 *
 * - Pooler de Supabase en modo transacción (puerto 6543): las versiones anteriores a Supavisor 2.10
 *   se cuelgan cuando llegan varias consultas encadenadas a la vez ("pipelining"): se envían y la
 *   respuesta nunca vuelve. La página de Inicio lanza más de diez de golpe, así que se quedaba cargando
 *   hasta que Vercel la cortaba a los 300 s. `max_pipeline: 1` lo evita (ver README de postgres.js).
 * - `query_timeout`: si un servidor o pooler deja de responder, la consulta falla con un error claro
 *   en lugar de colgar la página. No se usa en modo local (PGlite).
 */
export function connectionOptions(
  url: string,
  env: Record<string, string | undefined> = process.env,
  { queryTimeout = true }: { queryTimeout?: boolean } = {},
) {
  const local = env.LOCAL_MODE === "1";
  const timeout = Number(env.DB_QUERY_TIMEOUT);
  return {
    ...(isSupabasePooler(url) ? { max_pipeline: 1 } : {}),
    ...(!local && queryTimeout ? { query_timeout: Number.isFinite(timeout) && timeout >= 0 && env.DB_QUERY_TIMEOUT ? timeout : 30 } : {}),
  };
}

export function createDb(
  url: string | undefined = process.env.DATABASE_URL,
  options: { max?: number; queryTimeout?: boolean } = {},
) {
  if (!url) {
    throw new Error(
      "Falta DATABASE_URL. Copia .env.example a .env.local o ejecuta `npm run local`.",
    );
  }
  const sql = postgres(url, {
    prepare: false,
    ...connectionOptions(url, process.env, { queryTimeout: options.queryTimeout }),
    // El modo local (PGlite) acepta una sola conexión a la vez. DB_POOL_MAX permite ajustarlo
    // (por ejemplo, en planes de Postgres con pocas conexiones).
    max: options.max ?? (Number(process.env.DB_POOL_MAX) || (process.env.LOCAL_MODE === "1" ? 1 : 5)),
  });
  return { db: drizzle(sql, { schema }), sql };
}

// Next.js compila cada ruta por separado y recarga módulos en desarrollo; guardar la
// conexión en `globalThis` evita abrir una por ruta (el modo local solo admite una).
const globalForDb = globalThis as unknown as { __crmDb?: ReturnType<typeof createDb> };

/** Instancia compartida (se crea la primera vez que se usa, no al importar). */
export function getDb(): Db {
  globalForDb.__crmDb ??= createDb();
  return globalForDb.__crmDb.db;
}
