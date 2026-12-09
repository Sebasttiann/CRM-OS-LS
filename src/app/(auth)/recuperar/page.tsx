import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getInstallState } from "@/lib/install-state";
import { recoveryStatus } from "@/lib/recovery";
import { getCurrentStaff } from "@/lib/session";
import { RecoveryForm } from "./recovery-form";

export const metadata = { title: "Recuperar acceso" };

async function RecoveryGate() {
  await connection();
  const state = await getInstallState();
  if (!state.hasAdmin) redirect("/setup");
  if (await getCurrentStaff()) redirect("/");
  return <RecoveryForm status={await recoveryStatus(getDb())} />;
}

export default function RecoveryPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Cargando…</p>}>
      <RecoveryGate />
    </Suspense>
  );
}
