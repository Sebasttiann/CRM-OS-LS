/**
 * Modo local: prueba el CRM en tu PC sin cuentas, sin Docker y sin instalar Postgres.
 *
 *   npm run local                 → base embebida + datos demo + app en http://localhost:3000
 *   npm run local -- --reset      → borra la base local y empieza de cero
 *   npm run local -- --sin-datos  → sin datos de demostración
 *   npm run local -- --puerto 3001
 *   npm run local -- --produccion → compila y usa `next start` (sin recarga en caliente; más rápido y estable)
 *   npm run local -- --limpiar    → borra la caché de Next (.next) antes de arrancar (si la página recarga en bucle)
 *
 * Levanta PGlite (Postgres compilado a WebAssembly) guardado en ~/.crm-light/db (fuera del
 * proyecto, para que Next no recargue la página en bucle) y lo expone
 * como un Postgres normal en el puerto 54329, así la app usa el mismo código que en producción.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { LOCAL_DB_DIR, migrateLegacyDb } from "./local-paths";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { seedDemo } from "../src/db/seed";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string, fallback: string) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const DB_DIR = LOCAL_DB_DIR;
const DB_PORT = 54329;
const APP_PORT = option("--puerto", "3000");
const DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${DB_PORT}/postgres`;

/** Secretos del modo local: se crean una vez y se guardan en .local (no se suben a Git). */
function localSecret(file: string): string {
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("hex");
  writeFileSync(file, secret);
  return secret;
}

async function main() {
  if (flag("--reset")) {
    rmSync(".local", { recursive: true, force: true });
    rmSync(LOCAL_DB_DIR, { recursive: true, force: true });
    console.log("• Base local borrada");
  }

  mkdirSync(".local", { recursive: true });
  if (migrateLegacyDb()) console.log(`• Base local movida a ${LOCAL_DB_DIR}`);
  mkdirSync(dirname(LOCAL_DB_DIR), { recursive: true });
  console.log("• Iniciando la base de datos local…");
  const pg = await PGlite.create({ dataDir: DB_DIR, extensions: { btree_gist } });
  const server = new PGLiteSocketServer({ db: pg, port: DB_PORT, host: "127.0.0.1" });
  await server.start();

  console.log("• Aplicando migraciones…");
  await runMigrations(DATABASE_URL);

  if (!flag("--sin-datos")) {
    const { db, sql } = createDb(DATABASE_URL, { max: 1 });
    try {
      const { seeded } = await seedDemo(db);
      console.log(seeded ? "• Datos de demostración cargados" : "• La base ya tenía datos");
    } finally {
      await sql.end();
    }
  }

  const authSecret = localSecret(".local/auth-secret");
  const encryptionKey = localSecret(".local/encryption-key");
  const cronSecret = process.env.CRON_SECRET || localSecret(".local/cron-secret");
  const nextBin = require.resolve("next/dist/bin/next");
  const prod = flag("--produccion");
  // Una build de producción (`next build`, `--produccion`) o un apagón dejan en `.next` restos que
  // hacen que `next dev` recargue la página en bucle. En modo desarrollo se parte de cero.
  if (!prod && (flag("--limpiar") || existsSync(".next/BUILD_ID"))) {
    rmSync(".next", { recursive: true, force: true });
    console.log("• Caché de Next (.next) borrada");
  }
  if (prod) {
    console.log("• Compilando la app (tarda un poco)…");
    const build = spawnSync(process.execPath, [nextBin, "build"], { stdio: "inherit" });
    if (build.status !== 0) throw new Error("falló la compilación (next build)");
  }
  console.log(`\n✓ Listo. Abre http://localhost:${APP_PORT}\n`);
  const app = spawn(process.execPath, [nextBin, prod ? "start" : "dev", "-p", APP_PORT], {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL,
      LOCAL_MODE: "1",
      APP_URL: `http://localhost:${APP_PORT}`,
      AUTH_SECRET: authSecret,
      ENCRYPTION_KEY: process.env.ENCRYPTION_KEY || encryptionKey,
      CRON_SECRET: cronSecret,
    },
  });

  // El "cron" del modo local: llama al tick cada minuto (recordatorios, agente pendiente, latido).
  const tick = setInterval(() => {
    fetch(`http://localhost:${APP_PORT}/api/cron/tick`, { headers: { authorization: `Bearer ${cronSecret}` } }).catch(() => {});
  }, 60_000);

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    clearInterval(tick);
    app.kill();
    await server.stop().catch(() => {});
    await pg.close().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  app.on("exit", shutdown);
}

main().catch((err) => {
  console.error("✗ No se pudo iniciar el modo local:", err instanceof Error ? err.message : err);
  process.exit(1);
});
