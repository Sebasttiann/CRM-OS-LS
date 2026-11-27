import { describe, expect, it } from "vitest";
import { brandStyle, contrast, DEFAULT_BRAND, normalizeHex, readableOn } from "../src/lib/color";

describe("color de marca", () => {
  it("solo acepta #rrggbb (el valor va a un atributo style)", () => {
    expect(normalizeHex("#2563EB")).toBe("#2563eb");
    for (const bad of ["red", "#fff", "#12345", "#gggggg", "#2563eb;background:url(x)", "", null, undefined]) {
      expect(normalizeHex(bad as string | null | undefined)).toBe(DEFAULT_BRAND);
    }
    expect(brandStyle("javascript:alert(1)")).toMatchObject({ "--brand": DEFAULT_BRAND });
    expect(brandStyle("#16a34a")["--brand-ink" as keyof ReturnType<typeof brandStyle>]).toContain("#16a34a");
  });

  it("calcula el contraste WCAG (blanco/negro = 21)", () => {
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 0);
    expect(contrast("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("elige texto oscuro sobre colores claros y blanco sobre oscuros", () => {
    expect(readableOn("#facc15")).toBe("#111111"); // amarillo
    expect(readableOn("#a7f3d0")).toBe("#111111"); // verde pastel
    expect(readableOn("#1e3a8a")).toBe("#ffffff"); // azul marino
    expect(readableOn("#7c3aed")).toBe("#ffffff"); // violeta
  });

  it("el texto elegido tiene contraste suficiente (≥ 4.5) con los colores de marca habituales", () => {
    const palette = ["#2563eb", "#16a34a", "#dc2626", "#f59e0b", "#0d9488", "#7c3aed", "#db2777", "#0ea5e9", "#facc15", "#1e3a8a", "#475569", "#ea580c"];
    for (const color of palette) {
      expect(contrast(color, readableOn(color)), color).toBeGreaterThanOrEqual(4.5);
    }
  });
});
