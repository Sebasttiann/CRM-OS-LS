import { connection } from "next/server";
import { getDb } from "@/db/client";
import { businessSettings, DEFAULT_BOOKING_POLICY } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { listTimezones } from "@/lib/timezones";
import { PasswordForm } from "./password-form";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Ajustes · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

export default async function SettingsPage() {
  await connection();
  await requireAdmin();
  const [business] = await getDb().select().from(businessSettings).limit(1);
  if (!business) return null;

  return (
    <div className="space-y-6">
      <SettingsForm
        timezones={listTimezones()}
        values={{
          name: business.name,
          timezone: business.timezone,
          currency: business.currency,
          brandColor: business.brandColor ?? "#2563eb",
          policy: { ...DEFAULT_BOOKING_POLICY, ...business.bookingPolicy },
        }}
      />
      <hr className="max-w-xl border-line" />
      <PasswordForm />
    </div>
  );
}
