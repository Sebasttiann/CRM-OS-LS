import { describe, expect, it } from "vitest";
import { isValidLogo, MAX_LOGO_CHARS } from "../src/lib/logo";

const url = (type: string, content: Buffer) => `data:image/${type};base64,${content.toString("base64")}`;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

describe("logo del negocio", () => {
  it("admite PNG, JPG y WebP", () => {
    expect(isValidLogo(url("png", PNG))).toBe(true);
    expect(isValidLogo(url("jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0])))).toBe(true);
    expect(isValidLogo(url("webp", Buffer.from("RIFF0000WEBPVP8 ")))).toBe(true);
  });

  it("rechaza SVG, contenido disfrazado, enlaces externos y archivos grandes", () => {
    expect(isValidLogo(url("svg+xml", Buffer.from("<svg onload=alert(1)>")))).toBe(false);
    expect(isValidLogo(url("png", Buffer.from("<script>alert(1)</script>")))).toBe(false);
    expect(isValidLogo("https://example.test/logo.png")).toBe(false);
    expect(isValidLogo(url("png", Buffer.concat([PNG, Buffer.alloc(MAX_LOGO_CHARS)])))).toBe(false);
    expect(isValidLogo(undefined)).toBe(false);
  });
});
