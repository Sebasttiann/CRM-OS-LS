/**
 * Servidor de producción para Docker, Coolify o un VPS (no hace falta en Vercel).
 *
 *   npm run build && npm run serve
 *
 * 1. Comprueba las variables obligatorias y dice cuál falta.
 * 2. Aplica las migraciones pendientes (SKIP_MIGRATIONS=1 para saltarlo).
 * 3. Arranca `next start` en PORT (3000 por defecto) escuchando en todas las interfaces.
 * 4. Llama a /api/cron/tick cada minuto: recordatorios, agente pendiente y latido. Así no hace falta
 *    configurar ningún cron externo.
 */
import { spawn } from "node:child_process";
import { runMigrations } from "../src/db/migrate";

const PORT = process.env.PORT || "3000";
const TICK_MS = 60_000;

function checkEnv() {
  const missing = ["DATABASE_URL", "AUTH_SECRET", "ENCRYPTION_KEY", "CRON_SECRET"].filter((n) => !process.env[n]?.trim());
  if (missing.length) {
    throw new Error(
      `faltan variables de entorno: ${missing.join(", ")}. Revisa .env.example y docs/DESPLIEGUE.md (los secretos se generan con docs/secretos.html).`,
    );
  }
  if (!process.env.APP_URL?.trim()) {
    console.warn("! Falta APP_URL (la URL pública, https://…). El inicio de sesión y WhatsApp la necesitan.");
  }
}

async function main() {
  checkEnv();

  if (process.env.SKIP_MIGRATIONS === "1") {
    console.log("• Migraciones omitidas (SKIP_MIGRATIONS=1)");
  } else {
    console.log("• Aplicando migraciones…");
    await runMigrations();
    console.log("✓ Migraciones al día");
  }

  const nextBin = require.resolve("next/dist/bin/next");
  const app = spawn(process.execPath, [nextBin, "start", "-p", PORT, "-H", "0.0.0.0"], { stdio: "inherit", env: process.env });

  const secret = process.env.CRON_SECRET!.trim();
  const tick = async () => {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api/cron/tick`, {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(50_000),
      });
      if (!res.ok) console.error(`✗ Tick respondió ${res.status}`);
    } catch {
      // La app todavía está arrancando o se está cerrando: se reintenta al minuto siguiente.
    }
  };
  const timer = setInterval(tick, TICK_MS);
  setTimeout(tick, 15_000); // primer latido poco después de arrancar

  let closing = false;
  const shutdown = (code = 0) => {
    if (closing) return;
    closing = true;
    clearInterval(timer);
    app.kill("SIGTERM");
    setTimeout(() => process.exit(code), 5_000).unref();
  };
  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));
  app.on("exit", (code) => {
    clearInterval(timer);
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error("✗ No se pudo iniciar:", err instanceof Error ? err.message : err);
  process.exit(1);
});
