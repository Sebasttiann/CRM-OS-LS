"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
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
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Iniciar sesión</h2>
        <p className="mt-1 text-sm text-muted">Entra con tu correo para ver tu agenda y tus conversaciones.</p>
      </div>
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
      <p className="border-t border-line pt-4 text-center text-sm">
        <Link href="/recuperar" className="text-muted underline underline-offset-2 hover:text-foreground">
          ¿Olvidaste tu contraseña?
        </Link>
      </p>
    </form>
  );
}
