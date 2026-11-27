/** Teléfonos en formato E.164 (+51999888777). Quita espacios, guiones y paréntesis. */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const digits = input.trim().replace(/[\s().-]/g, "");
  if (!/^\+?\d{7,15}$/.test(digits)) return null;
  return digits.startsWith("+") ? digits : `+${digits}`;
}

export const PHONE_HINT = "Con código de país, p. ej. +51 999 888 777";
