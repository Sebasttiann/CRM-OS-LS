import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import * as schema from "../src/db/schema";
import { buildSetupSql, SETUP_SQL_PATH } from "../scripts/setup-sql";

describe("supabase/setup.sql", () => {
  it("está al día con las migraciones (si falla: npm run db:setup-sql)", () => {
    expect(readFileSync(SETUP_SQL_PATH, "utf8")).toBe(buildSetupSql());
  });

  it("crea el esquema completo y las migraciones posteriores no se repiten", async () => {
    const pg = await PGlite.create({ extensions: { btree_gist } });
    await pg.exec(buildSetupSql());
    const db = drizzle(pg, { schema });
    // Si Drizzle intentara aplicarlas otra vez, fallaría con "already exists".
    await migrate(db, { migrationsFolder: "./drizzle" });
    const { rows } = await pg.query<{ n: number }>("select count(*)::int as n from drizzle.__drizzle_migrations");
    const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: unknown[] };
    expect(rows[0].n).toBe(journal.entries.length);
    const guard = await pg.query("select 1 from pg_constraint where conname = 'no_double_booking'");
    expect(guard.rows.length).toBe(1);
    await pg.close();
  });
});

describe("generador de secretos", () => {
  it("public/secretos.html es copia exacta de docs/secretos.html", () => {
    expect(readFileSync("public/secretos.html", "utf8")).toBe(readFileSync("docs/secretos.html", "utf8"));
  });
});
