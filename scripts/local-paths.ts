/**
 * Dónde vive la base del modo local.
 *
 * Está FUERA del proyecto a propósito: Next (Turbopack) vigila toda la carpeta del proyecto y
 * PGlite escribe en sus archivos con cada consulta, lo que provocaba una recarga infinita de la página.
 */
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export const LOCAL_DB_DIR = join(homedir(), ".crm-light", "db");
const LEGACY_DB_DIR = ".local/db";

/** Si había una base en `.local/db` (versión anterior), la copia a la ubicación nueva una sola vez. */
export function migrateLegacyDb(): boolean {
  if (existsSync(LOCAL_DB_DIR) || !existsSync(LEGACY_DB_DIR)) return false;
  mkdirSync(dirname(LOCAL_DB_DIR), { recursive: true });
  cpSync(LEGACY_DB_DIR, LOCAL_DB_DIR, { recursive: true });
  return true;
}
