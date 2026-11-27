/**
 * Ninguna tabla puede quedar abierta a quien no sea el CRM (p. ej. la Data API de Supabase con la
 * clave pública). Toda tabla nueva debe activar RLS en su migración.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers";

let pg: PGlite;
beforeEach(async () => {
  ({ pg } = await createTestDb());
});

const SEED = "insert into contacts (full_name, source) values ('Paciente', 'manual')";
const count = async () => Number((await pg.query<{ n: string }>("select count(*) as n from contacts")).rows[0].n);

describe("seguridad de la base de datos", () => {
  it("todas las tablas tienen RLS activado", async () => {
    const { rows } = await pg.query<{ relname: string }>(
      "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity",
    );
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it("un rol ajeno no lee, escribe ni borra, aunque tenga permisos sobre las tablas", async () => {
    await pg.exec(SEED);
    // Lo mismo que hace Supabase con `anon`: permisos completos sobre las tablas de `public`.
    await pg.exec("create role anon_test; grant usage on schema public to anon_test; grant select, insert, update, delete on all tables in schema public to anon_test; set role anon_test");
    expect(await count()).toBe(0);
    await expect(pg.exec(SEED)).rejects.toThrow(/row-level security/);
    await pg.exec("delete from contacts");
    await pg.exec("reset role");
    expect(await count()).toBe(1);
  });

  it("el dueño de las tablas (el CRM) sigue trabajando aunque no sea superusuario", async () => {
    await pg.exec("create role crm_owner; grant usage, create on schema public to crm_owner; alter table contacts owner to crm_owner; set role crm_owner");
    await pg.exec(SEED);
    expect(await count()).toBe(1);
    await pg.exec("reset role");
  });
});
