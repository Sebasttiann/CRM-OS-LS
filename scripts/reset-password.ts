/**
 * Restablece la contraseña de una cuenta cuando se olvidó (no hay correo de recuperación).
 *
 *   npm run admin:reset-password                       → modo local (~/.crm-light/db), única cuenta
 *   npm run admin:reset-password -- --correo ana@x.com → si hay varias cuentas
 *   npm run admin:reset-password -- --remoto           → usa DATABASE_URL (Supabase, VPS…)
 *   npm run admin:reset-password -- --carpeta ruta/db  → otra base local (p. ej. una copia)
 *
 * Genera una contraseña temporal, la muestra UNA vez en tu terminal y cierra todas las sesiones
 * abiertas de esa cuenta. Cámbiala después de entrar. Nunca se escribe en archivos ni en logs.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createConnection } from "node:net";
import { eq } from "drizzle-orm";
import type { Db } from "../src/db/client";
import { authSession, authUser } from "../src/db/schema";
import { createAuth } from "../src/lib/auth";
import { LOCAL_DB_DIR, migrateLegacyDb } from "./local-paths";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

migrateLegacyDb();
const LOCAL_DIR = LOCAL_DB_DIR;
const LOCAL_PORT = 54329;

function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

async function openDatabase(): Promise<{ db: Db; close: () => Promise<void> }> {
  if (flag("--remoto")) {
    const { createDb } = await import("../src/db/client");
    const { db, sql } = createDb(undefined, { max: 1 });
    return { db, close: () => sql.end() };
  }
  const dir = option("--carpeta") ?? LOCAL_DIR;
  if (!existsSync(dir)) {
    throw new Error(`No hay base local en ${dir}. Para Supabase u otro servidor usa --remoto.`);
  }
  if (dir === LOCAL_DIR && (await portInUse(LOCAL_PORT))) {
    throw new Error("El modo local está encendido. Ciérralo (Ctrl+C) y vuelve a ejecutar este comando.");
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  const { drizzle } = await import("drizzle-orm/pglite");
  const schema = await import("../src/db/schema");
  const pg = await PGlite.create({ dataDir: dir, extensions: { btree_gist } });
  return { db: drizzle(pg, { schema }) as unknown as Db, close: () => pg.close() };
}

async function main() {
  const { db, close } = await openDatabase();
  try {
    const users = await db.select().from(authUser);
    if (users.length === 0) throw new Error("No hay cuentas. Abre /setup para crear el administrador.");

    const email = option("--correo")?.toLowerCase();
    const user = email ? users.find((u) => u.email === email) : users.length === 1 ? users[0] : undefined;
    if (!user) {
      const list = users.map((u) => `  - ${u.email}`).join("\n");
      throw new Error(
        email
          ? `No existe una cuenta con el correo ${email}. Cuentas:\n${list}`
          : `Hay varias cuentas; indica cuál con --correo:\n${list}`,
      );
    }

    const temporary = randomBytes(12).toString("base64url"); // 16 caracteres
    // El secreto no se usa para nada aquí (no se crean sesiones), solo lo exige la configuración.
    const auth = createAuth(db, { appUrl: "http://localhost", secret: randomBytes(32).toString("hex") });
    const ctx = await auth.$context;
    await ctx.internalAdapter.updatePassword(user.id, await ctx.password.hash(temporary));
    await db.delete(authSession).where(eq(authSession.userId, user.id));

    console.log(`\n✓ Contraseña restablecida para ${user.email}`);
    console.log(`  Contraseña temporal: ${temporary}`);
    console.log("  Se cerraron sus sesiones abiertas. Entra y cámbiala cuanto antes.\n");
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error("✗", err instanceof Error ? err.message : err);
  process.exit(1);
});
