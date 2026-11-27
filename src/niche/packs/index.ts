import abogados from "./abogados.json";
import dental from "./dental.json";
import general from "./general.json";
import { nichePackSchema, type NichePack } from "../schema";

/**
 * Paquetes incluidos en el repo. Para añadir uno nuevo: crea `<nicho>.json` aquí
 * y regístralo abajo. Ver docs/ADAPTAR-NICHO.md.
 */
// El orden es el de la lista en la instalación: "general" va al final ("Otro negocio…").
const raw = { dental, abogados, general } as const;

export type BundledNicheKey = keyof typeof raw;

export const bundledNiches = Object.fromEntries(
  Object.entries(raw).map(([key, value]) => [key, nichePackSchema.parse(value)]),
) as Record<BundledNicheKey, NichePack>;

export function listBundledNiches() {
  return Object.values(bundledNiches).map((p) => ({ key: p.key, label: p.label }));
}
