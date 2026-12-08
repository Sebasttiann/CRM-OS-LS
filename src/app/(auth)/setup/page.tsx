import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { businessSettings } from "@/db/schema";
import { getInstallState } from "@/lib/install-state";
import { getCurrentStaff } from "@/lib/session";
import { listTimezones } from "@/lib/timezones";
import { listBundledNiches } from "@/niche/packs";
import { AdminForm } from "./admin-form";
import { WizardForm } from "./wizard-form";

export const metadata = { title: "Instalación · CRM Opensource" };

async function SetupGate() {
  await connection();
  const state = await getInstallState();
  if (state.setupDone) redirect("/");
  if (!state.hasAdmin) return <AdminForm />;

  const me = await getCurrentStaff();
  if (!me) redirect("/login");
  if (me.role !== "admin") redirect("/");

  const [business] = await getDb().select().from(businessSettings).limit(1);
  const niches = listBundledNiches();
  return (
    <WizardForm
      defaults={{
        businessName: business?.name ?? "",
        timezone: business?.timezone ?? "UTC",
        niche: business?.nicheKey ?? niches[0].key,
      }}
      niches={niches}
      timezones={listTimezones()}
      detectTimezone={!business || business.timezone === "UTC"}
    />
  );
}

export default function SetupPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Cargando…</p>}>
      <SetupGate />
    </Suspense>
  );
}
