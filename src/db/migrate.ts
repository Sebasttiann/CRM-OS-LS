/**
 * Aplica las migraciones de ./drizzle a la base indicada por DATABASE_URL.
 * Uso: `npm run db:migrate`. En Vercel se ejecuta dentro del build.
 */
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./client";

export async function runMigrations(url = process.env.DATABASE_URL) {
  // Sin límite de tiempo por consulta: una migración grande puede tardar más que una consulta normal.
  const { db, sql } = createDb(url, { max: 1, queryTimeout: false });
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
  } finally {
    await sql.end();
  }
}

type ErrorLike = { message?: string; code?: string; cause?: unknown };

/** Causa de fondo de un error (Drizzle envuelve el error real de Postgres en `cause`). */
export function rootCause(err: unknown): { message: string; code?: string } {
  let current: ErrorLike | undefined = typeof err === "object" && err ? (err as ErrorLike) : undefined;
  let found: ErrorLike | undefined = current;
  for (let i = 0; i < 6 && current; i++) {
    if (current.code || current.message) found = current;
    current = typeof current.cause === "object" && current.cause ? (current.cause as ErrorLike) : undefined;
  }
  return { message: found?.message ?? String(err), code: found?.code };
}

/** Qué hacer según la causa. Nunca incluye la cadena de conexión ni la contraseña. */
export function migrationHint({ message, code }: { message: string; code?: string }): string {
  const text = `${code ?? ""} ${message}`.toLowerCase();
  if (text.includes("tenant or user not found"))
    return "El usuario o el proyecto de la cadena no coincide. Copia de nuevo la cadena del Transaction pooler desde Supabase → Connect: el usuario debe ser postgres.TU_ID_DE_PROYECTO (no solo «postgres») y la región debe ser la de tu proyecto.";
  if (text.includes("password authentication failed") || code === "28P01")
    return "La contraseña de la cadena es incorrecta. Restablécela en Supabase → Project Settings → Database (usa solo letras y números) y reemplaza [YOUR-PASSWORD] sin dejar los corchetes.";
  if (text.includes("enotfound") || text.includes("getaddrinfo"))
    return "No se encuentra el servidor de la cadena. Revisa que esté completa y que no tenga espacios ni comillas al principio o al final.";
  if (text.includes("etimedout") || text.includes("econnrefused") || text.includes("ehostunreach") || text.includes("enetunreach"))
    return "No se pudo llegar al servidor. En Vercel usa la cadena del Transaction pooler (puerto 6543), no la conexión directa (IPv6). Si es Supabase gratis, el proyecto puede estar pausado: reanúdalo.";
  if (text.includes("ssl") || text.includes("tls"))
    return "Problema de conexión segura (SSL). Usa la cadena del pooler tal como la da Supabase.";
  if (text.includes("invalid url") || text.includes("invalid connection") || text.includes("port"))
    return "La cadena de conexión no tiene un formato válido. Si la contraseña tiene símbolos (@ # / ?), cámbiala por una de solo letras y números.";
  if (text.includes("permission denied"))
    return "El usuario no tiene permisos para crear tablas. Usa la cadena del usuario «postgres» de Supabase.";
  return "Revisa DATABASE_URL (cadena del Transaction pooler, puerto 6543, con tu contraseña) y vuelve a desplegar. Guía: docs/DESPLIEGUE.md, tabla de errores.";
}

// Ejecución directa: `tsx src/db/migrate.ts`
const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("src/db/migrate.ts");
if (isMain) {
  if (!process.env.DATABASE_URL?.trim()) {
    console.error(
      process.env.VERCEL
        ? "✗ Falta DATABASE_URL. En Vercel → Settings → Environment Variables agrega la cadena del Transaction pooler de Supabase (puerto 6543) y vuelve a desplegar. Guía: docs/DESPLIEGUE.md"
        : "✗ Falta DATABASE_URL. Copia .env.example a .env.local o, para probar en tu PC, usa `npm run local`.",
    );
    process.exit(1);
  }
  console.log("• Aplicando migraciones…");
  runMigrations()
    .then(() => console.log("✓ Migraciones aplicadas"))
    .catch((err) => {
      const cause = rootCause(err);
      console.error(`✗ Error al migrar: ${cause.message}${cause.code ? ` (código ${cause.code})` : ""}`);
      console.error(`  Qué hacer: ${migrationHint(cause)}`);
      process.exit(1);
    });
}
