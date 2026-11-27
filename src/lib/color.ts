/**
 * Color de marca: validación y elección del texto legible encima (WCAG).
 * El color viene de la base (lo escribe el admin), así que SOLO se acepta #rrggbb antes de
 * ponerlo en un atributo `style`.
 */
import type { CSSProperties } from "react";

export const DEFAULT_BRAND = "#2563eb";

export function normalizeHex(value: string | null | undefined): string {
  return /^#[0-9a-fA-F]{6}$/.test(value ?? "") ? (value as string).toLowerCase() : DEFAULT_BRAND;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Luminancia relativa (0 negro … 1 blanco). */
export function luminance(hex: string): number {
  const h = normalizeHex(hex).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Relación de contraste WCAG entre dos colores (1 a 21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Blanco o casi negro, el que mejor se lea sobre `background`. */
export function readableOn(background: string): string {
  return contrast(background, "#ffffff") >= contrast(background, "#111111") ? "#ffffff" : "#111111";
}

/** Variables CSS del color de marca para un contenedor. */
export function brandStyle(hex: string | null | undefined): CSSProperties {
  const brand = normalizeHex(hex);
  return {
    "--brand": brand,
    "--brand-fg": readableOn(brand),
    // Se declara aquí (y no solo en globals.css) porque un var() se resuelve donde se declara:
    // si no, la tinta seguiría calculada con el azul por defecto.
    "--brand-ink": `color-mix(in srgb, ${brand} 70%, var(--foreground))`,
  } as CSSProperties;
}
