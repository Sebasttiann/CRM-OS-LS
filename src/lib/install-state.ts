/**
 * Estado de la instalación: decide si hay que mostrar /setup, /login o la app.
 * Solo servidor. Lee la base, así que debe llamarse dentro de <Suspense>.
 */
import { count } from "drizzle-orm";
import { getDb } from "@/db/client";
import { authUser, businessSettings } from "@/db/schema";

export type InstallState = {
  /** Ya existe al menos un usuario (el administrador). */
  hasAdmin: boolean;
  /** El asistente de instalación terminó. */
  setupDone: boolean;
  businessName: string | null;
  /** Color de marca (#rrggbb) o null. */
  brandColor: string | null;
  /** Logo como "data URL" o null. */
  logo: string | null;
};

export async function getInstallState(): Promise<InstallState> {
  const db = getDb();
  const [[users], [business]] = await Promise.all([
    db.select({ total: count() }).from(authUser),
    db.select().from(businessSettings).limit(1),
  ]);
  return {
    hasAdmin: users.total > 0,
    setupDone: Boolean(business?.setupCompletedAt),
    businessName: business?.name ?? null,
    brandColor: business?.brandColor ?? null,
    logo: business?.logoUrl ?? null,
  };
}
