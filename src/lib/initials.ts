/** Iniciales para avatares ("Ana Torres" → "AT"). Sirve en servidor y cliente. */
export function initialsOf(name: string) {
  return name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
}
