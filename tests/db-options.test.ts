import { describe, expect, it } from "vitest";
import { connectionOptions, isSupabasePooler } from "../src/db/client";

const POOLER = "postgresql://postgres.abcdefgh:clave@aws-0-us-east-2.pooler.supabase.com:6543/postgres";

describe("ajustes de conexión según la base", () => {
  it("reconoce el pooler de Supabase por host o por puerto", () => {
    expect(isSupabasePooler(POOLER)).toBe(true);
    expect(isSupabasePooler("postgres://u:p@db.ejemplo.com:6543/x")).toBe(true);
    expect(isSupabasePooler("postgres://u:p@aws-0-eu.pooler.supabase.com:5432/postgres")).toBe(true);
    expect(isSupabasePooler("postgres://crm:p@db:5432/crm")).toBe(false);
    expect(isSupabasePooler("esto no es una url")).toBe(false);
  });

  it("en el pooler de Supabase desactiva el pipelining (se cuelga con varias consultas a la vez)", () => {
    expect(connectionOptions(POOLER, {})).toMatchObject({ max_pipeline: 1 });
  });

  it("con Postgres normal (Docker, VPS) mantiene el pipelining", () => {
    expect(connectionOptions("postgres://crm:p@db:5432/crm", {})).not.toHaveProperty("max_pipeline");
  });

  it("pone un límite de tiempo por consulta para no colgar la página", () => {
    expect(connectionOptions(POOLER, {})).toMatchObject({ query_timeout: 30 });
    expect(connectionOptions(POOLER, { DB_QUERY_TIMEOUT: "10" })).toMatchObject({ query_timeout: 10 });
    expect(connectionOptions(POOLER, { DB_QUERY_TIMEOUT: "0" })).toMatchObject({ query_timeout: 0 });
  });

  it("no lo pone en modo local ni en las migraciones", () => {
    expect(connectionOptions(POOLER, { LOCAL_MODE: "1" })).not.toHaveProperty("query_timeout");
    expect(connectionOptions(POOLER, {}, { queryTimeout: false })).not.toHaveProperty("query_timeout");
  });
});
