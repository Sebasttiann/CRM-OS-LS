import { describe, expect, it } from "vitest";
import { bundledNiches } from "../src/niche/packs";
import { expandDays, nichePackSchema } from "../src/niche/schema";

describe("paquetes de nicho", () => {
  it("los paquetes incluidos son válidos", () => {
    expect(Object.keys(bundledNiches)).toEqual(expect.arrayContaining(["dental", "abogados"]));
  });

  it("rechaza un paquete sin servicios", () => {
    const roto = { ...bundledNiches.dental, services: [] };
    expect(nichePackSchema.safeParse(roto).success).toBe(false);
  });

  it("rechaza un horario mal escrito", () => {
    const roto = { ...bundledNiches.dental, availability_default: { mon: ["9-13"] } };
    expect(nichePackSchema.safeParse(roto).success).toBe(false);
  });

  it("expande rangos de días (0 = domingo)", () => {
    expect(expandDays("mon-fri")).toEqual([1, 2, 3, 4, 5]);
    expect(expandDays("sat")).toEqual([6]);
    expect(expandDays("fri-mon")).toEqual([5, 6, 0, 1]);
    expect(() => expandDays("lun")).toThrow();
  });
});
