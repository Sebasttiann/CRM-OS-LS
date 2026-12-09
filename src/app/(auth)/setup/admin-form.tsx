"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { Button, Field, FormMessage, TextInput } from "@/components/form";

/** Paso 1 de la instalación: crear la cuenta del administrador (solo se puede una vez). */
export function AdminForm() {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    if (password !== String(data.get("confirm") ?? "")) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    setError(undefined);
    const { error } = await authClient.signUp.email({
      name: String(data.get("name") ?? "").trim(),
      email: String(data.get("email") ?? "").trim(),
      password,
    });
    if (error) {
      setBusy(false);
      setError(error.message || "No se pudo crear la cuenta.");
      return;
    }
    router.replace("/setup");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted">Paso 1 de 2</p>
        <h2 className="text-2xl font-semibold tracking-tight">Crea tu cuenta de administrador</h2>
        <p className="mt-1 text-sm text-muted">
          Será la única cuenta que puede entrar. Después de crearla, el registro se cierra.
        </p>
      </div>
      <Field label="Tu nombre">
        <TextInput name="name" autoComplete="name" required minLength={2} autoFocus />
      </Field>
      <Field label="Correo">
        <TextInput name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Contraseña" hint={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}>
        <TextInput
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD_LENGTH}
        />
      </Field>
      <Field label="Repite la contraseña">
        <TextInput name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <FormMessage error={error} />
      <Button type="submit" busy={busy} className="w-full">
        {busy ? "Creando…" : "Crear cuenta y continuar"}
      </Button>
    </form>
  );
}
