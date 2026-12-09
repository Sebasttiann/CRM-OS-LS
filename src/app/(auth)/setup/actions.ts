"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { BRAND_TAG } from "@/lib/brand";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { businessSettings } from "@/db/schema";
import { applyNichePack } from "@/niche/apply";
import { bundledNiches, type BundledNicheKey } from "@/niche/packs";
import type { FormState } from "@/lib/form-state";
import { getInstallState } from "@/lib/install-state";
import { requireAdmin } from "@/lib/session";
import { isValidTimezone } from "@/lib/timezones";

const wizardSchema = z.object({
  businessName: z.string().trim().min(2, "Escribe el nombre de tu negocio.").max(80),
  timezone: z.string().refine(isValidTimezone, "Elige una zona horaria válida."),
  niche: z.string().refine((k): k is BundledNicheKey => k in bundledNiches, "Elige un nicho."),
});

/** Paso 2 de la instalación: nombre, zona horaria y nicho. Solo el administrador. */
export async function completeSetupAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  if ((await getInstallState()).setupDone) redirect("/");

  const parsed = wizardSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  }

  const { businessName, timezone, niche } = parsed.data;
  const db = getDb();
  try {
    await applyNichePack(db, bundledNiches[niche as BundledNicheKey], { businessName, timezone });
    await db
      .update(businessSettings)
      .set({ setupCompletedAt: sql`now()` })
      .where(eq(businessSettings.id, true));
  } catch (err) {
    console.error("[setup] no se pudo aplicar el nicho:", err instanceof Error ? err.message : err);
    return { error: "No se pudo guardar la configuración. Revisa el Estado del sistema." };
  }
  updateTag(BRAND_TAG); // el login y las pestañas pasan a mostrar el negocio

  redirect("/");
}
