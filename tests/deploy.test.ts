import { describe, expect, it } from "vitest";
import { runTick } from "../src/scheduling/tick";
import { createTestDb } from "./helpers";
import { appUrl, isPublicUrl } from "../src/lib/app-url";
import { CRON_SECRET_PLACEHOLDER, pgCronSql } from "../src/lib/cron-sql";

describe("URL pública", () => {
  it("usa APP_URL sin barra final", () => {
    expect(appUrl({ APP_URL: "https://crm.ejemplo.com/" })).toBe("https://crm.ejemplo.com");
  });
  it("en Vercel, sin APP_URL, usa el dominio de producción", () => {
    expect(appUrl({ VERCEL_PROJECT_PRODUCTION_URL: "mi-crm.vercel.app" })).toBe("https://mi-crm.vercel.app");
  });
  it("sin nada, localhost", () => {
    expect(appUrl({})).toBe("http://localhost:3000");
  });
  it("distingue localhost de una URL pública", () => {
    expect(isPublicUrl("http://localhost:3000")).toBe(false);
    expect(isPublicUrl("http://127.0.0.1:3000")).toBe(false);
    expect(isPublicUrl("https://localhost-crm.com")).toBe(true);
    expect(isPublicUrl("https://mi-crm.vercel.app")).toBe(true);
  });
});

describe("tick en una instalación recién desplegada", () => {
  it("no falla antes de completar /setup (el cron ya llama cada minuto)", async () => {
    const { db, pg } = await createTestDb();
    await expect(runTick(db, new Date("2026-12-01T12:00:00Z"))).resolves.toMatchObject({ agentJobs: 0, reminders: { sent: 0 } });
    await pg.close();
  });
});

describe("SQL de pg_cron", () => {
  const sql = pgCronSql("https://mi-crm.vercel.app/");
  it("llama al tick de la app cada minuto", () => {
    expect(sql).toContain("'https://mi-crm.vercel.app/api/cron/tick'");
    expect(sql).toContain("'* * * * *'");
  });
  it("no incluye el secreto real, solo el marcador", () => {
    expect(sql).toContain(`Bearer ${CRON_SECRET_PLACEHOLDER}`);
  });
  it("se puede ejecutar dos veces (borra el trabajo anterior)", () => {
    expect(sql.indexOf("cron.unschedule")).toBeLessThan(sql.indexOf("cron.schedule("));
  });
  it("escapa comillas de la URL", () => {
    expect(pgCronSql("https://x.com/o'k")).toContain("o''k");
  });
});

describe("direcciones de Vercel", () => {
  it("junta las del proyecto, sin duplicar el esquema", async () => {
    const { vercelOrigins } = await import("../src/lib/app-url");
    expect(
      vercelOrigins({ VERCEL_PROJECT_PRODUCTION_URL: "crm.vercel.app", VERCEL_BRANCH_URL: "https://crm-git-main.vercel.app/", VERCEL_URL: " crm-abc.vercel.app " }),
    ).toEqual(["https://crm.vercel.app", "https://crm-git-main.vercel.app", "https://crm-abc.vercel.app"]);
  });
  it("fuera de Vercel no hay ninguna", async () => {
    const { vercelOrigins } = await import("../src/lib/app-url");
    expect(vercelOrigins({})).toEqual([]);
  });
});
