/**
 * Marca pública del negocio (nombre, logo y color) para lo que se ve SIN sesión: el login, la
 * recuperación de acceso y el título de las pestañas. Se cachea (no cambia en cada visita) y se
 * invalida con `updateTag(BRAND_TAG)` cuando se guarda el nombre, el logo, el color o la instalación.
 *
 * Se lee siempre en la petición (`connection()`), nunca al compilar: al compilar no hay base y el
 * nombre del proyecto quedaría fijo en el HTML aunque el negocio ya esté configurado.
 */
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { businessSettings } from "@/db/schema";

/** Nombre del proyecto: se usa antes de configurar el negocio (instalación). */
export const PRODUCT_NAME = "CRM Opensource";
export const BRAND_TAG = "business-brand";

export type PublicBrand = { name: string; logo: string | null; brandColor: string | null; configured: boolean };

const UNCONFIGURED: PublicBrand = { name: PRODUCT_NAME, logo: null, brandColor: null, configured: false };

// Si la consulta falla, lanza: así el error no queda guardado en la caché durante horas.
async function readBrand(): Promise<PublicBrand> {
  "use cache";
  cacheTag(BRAND_TAG);
  cacheLife("hours");
  const [b] = await getDb()
    .select({ name: businessSettings.name, logo: businessSettings.logoUrl, color: businessSettings.brandColor, done: businessSettings.setupCompletedAt })
    .from(businessSettings)
    .limit(1);
  if (!b?.done) return UNCONFIGURED;
  return { name: b.name, logo: b.logo, brandColor: b.color, configured: true };
}

export async function getPublicBrand(): Promise<PublicBrand> {
  await connection();
  try {
    return await readBrand();
  } catch {
    // Base caída o sin migrar: nombre del proyecto, sin guardarlo en caché.
    return UNCONFIGURED;
  }
}
