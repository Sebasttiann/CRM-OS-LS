import { describe, expect, it } from "vitest";
import { migrationHint, rootCause } from "../src/db/migrate";

describe("errores de migración legibles", () => {
  it("saca la causa real de un error envuelto por Drizzle", () => {
    const err = Object.assign(new Error("Failed query: CREATE SCHEMA IF NOT EXISTS \"drizzle\""), {
      cause: Object.assign(new Error("Tenant or user not found"), { code: "XX000" }),
    });
    expect(rootCause(err)).toEqual({ message: "Tenant or user not found", code: "XX000" });
  });

  it("si no hay causa, usa el propio mensaje", () => {
    expect(rootCause(new Error("boom"))).toEqual({ message: "boom", code: undefined });
    expect(rootCause("texto")).toEqual({ message: "texto", code: undefined });
  });

  it("da una pista distinta según la causa", () => {
    expect(migrationHint({ message: "Tenant or user not found" })).toContain("postgres.TU_ID_DE_PROYECTO");
    expect(migrationHint({ message: "password authentication failed for user", code: "28P01" })).toContain("contraseña");
    expect(migrationHint({ message: "getaddrinfo ENOTFOUND db.x.supabase.co", code: "ENOTFOUND" })).toContain("servidor");
    expect(migrationHint({ message: "connect ETIMEDOUT" })).toContain("Transaction pooler");
    expect(migrationHint({ message: "algo raro" })).toContain("DATABASE_URL");
  });

  it("las pistas nunca incluyen una cadena de conexión", () => {
    for (const m of ["Tenant or user not found", "password authentication failed", "ENOTFOUND", "ETIMEDOUT", "otra cosa"]) {
      expect(migrationHint({ message: m })).not.toMatch(/postgres(ql)?:\/\//);
    }
  });
});
