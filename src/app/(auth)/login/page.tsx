import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getInstallState } from "@/lib/install-state";
import { getCurrentStaff } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Iniciar sesión · CRM Opensource" };

async function LoginGate() {
  await connection();
  const state = await getInstallState();
  if (!state.hasAdmin) redirect("/setup");
  if (await getCurrentStaff()) redirect("/");
  return <LoginForm />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Cargando…</p>}>
      <LoginGate />
    </Suspense>
  );
}
