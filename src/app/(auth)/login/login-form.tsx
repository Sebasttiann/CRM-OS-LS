"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button, Field, FormMessage, TextInput } from "@/components/form";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    const { error } = await authClient.signIn.email({
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
    });
    if (error) {
      setBusy(false);
      setError(
        error.status === 429
          ? "Demasiados intentos. Espera unos segundos y prueba de nuevo."
          : "Correo o contraseña incorrectos.",
      );
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h2 className="text-lg font-semibold">Iniciar sesión</h2>
      <Field label="Correo">
        <TextInput name="email" type="email" autoComplete="email" required autoFocus />
      </Field>
      <Field label="Contraseña">
        <TextInput name="password" type="password" autoComplete="current-password" required />
      </Field>
      <FormMessage error={error} />
      <Button type="submit" busy={busy} className="w-full">
        {busy ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}
