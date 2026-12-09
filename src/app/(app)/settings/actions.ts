"use server";

import { revalidatePath, updateTag } from "next/cache";
import { BRAND_TAG } from "@/lib/brand";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { businessSettings } from "@/db/schema";
import type { FormState } from "@/lib/form-state";
import { isValidLogo } from "@/lib/logo";
import { requireAdmin } from "@/lib/session";
import { isValidTimezone } from "@/lib/timezones";

const int = (min: number, max: number, msg: string) =>
  z.coerce.number().int(msg).min(min, msg).max(max, msg);

const settingsSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre del negocio.").max(80),
  timezone: z.string().refine(isValidTimezone, "Elige una zona horaria válida."),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "La moneda son 3 letras (USD, PEN, EUR…)."),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "El color debe ser como #2563eb."),
  slot_step_min: z.coerce.number().refine((n) => [5, 10, 15, 20, 30, 60].includes(n), "Intervalo no válido."),
  min_notice_hours: int(0, 168, "El aviso mínimo va de 0 a 168 horas."),
  booking_window_days: int(1, 365, "La ventana de reserva va de 1 a 365 días."),
  cancel_min_hours: int(0, 168, "El plazo de cancelación va de 0 a 168 horas."),
  reschedule_min_hours: int(0, 168, "El plazo para reagendar va de 0 a 168 horas."),
});

export async function saveSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();

  const parsed = settingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };

  const { name, timezone, currency, brandColor, ...policy } = parsed.data;
  await getDb()
    .update(businessSettings)
    .set({ name, timezone, currency, brandColor, bookingPolicy: policy })
    .where(eq(businessSettings.id, true));

  // Refresca el encabezado (nombre del negocio) y el formulario con lo recién guardado.
  revalidatePath("/", "layout");
  updateTag(BRAND_TAG); // login y pestañas
  return { ok: true };
}

/** Guarda (o quita, con null) el logo que el navegador ya redujo. */
export async function saveLogoAction(logo: string | null): Promise<FormState> {
  await requireAdmin();
  if (logo !== null && !isValidLogo(logo)) return { error: "Esa imagen no se puede usar como logo. Prueba con otra." };
  await getDb().update(businessSettings).set({ logoUrl: logo }).where(eq(businessSettings.id, true));
  revalidatePath("/", "layout");
  updateTag(BRAND_TAG);
  return { ok: true };
}
