import { describe, expect, it } from "vitest";
import { ContactError, parseBirthDate } from "@/crm/contacts";
import { ageOn, formatPlainDate } from "@/lib/format";

describe("fecha de nacimiento", () => {
  const today = new Date("2026-11-25T12:00:00Z");

  it("acepta fechas reales y vacío", () => {
    expect(parseBirthDate("1990-03-16", today)).toBe("1990-03-16");
    expect(parseBirthDate("", today)).toBeNull();
    expect(parseBirthDate(undefined, today)).toBeNull();
  });

  it("rechaza fechas imposibles, futuras o muy antiguas", () => {
    for (const bad of ["1990-02-30", "16/03/1990", "2027-01-01", "1899-12-31"]) {
      expect(() => parseBirthDate(bad, today)).toThrow(ContactError);
    }
  });

  it("calcula la edad y la muestra sin desfase de zona", () => {
    expect(ageOn("1990-11-25", "2026-11-25")).toBe(36);
    expect(ageOn("1990-11-26", "2026-11-25")).toBe(35);
    expect(formatPlainDate("1990-03-16")).toBe("16 mar 1990");
  });
});
