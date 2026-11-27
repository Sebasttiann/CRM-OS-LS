"use client";

import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { Button, Field, FormMessage, TextInput } from "@/components/form";

/** Cambiar la contraseña propia. Cierra las demás sesiones abiertas. */
export function PasswordForm() {
  const [error, setError] = useState<string>();
  const [ok, setOk] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const newPassword = String(data.get("newPassword") ?? "");
    setOk(undefined);
    if (newPassword !== String(data.get("confirm") ?? "")) {
      setError("Las contraseñas nuevas no coinciden.");
      return;
    }
    setBusy(true);
    setError(undefined);
    const { error } = await authClient.changePassword({
      currentPassword: String(data.get("currentPassword") ?? ""),
      newPassword,
      revokeOtherSessions: true,
    });
    setBusy(false);
    if (error) {
      setError(
        error.status === 429
          ? "Demasiados intentos. Espera unos segundos."
          : error.code === "INVALID_PASSWORD"
            ? "La contraseña actual no es correcta."
            : error.message || "No se pudo cambiar la contraseña.",
      );
      return;
    }
    form.reset();
    setOk("Contraseña cambiada. Se cerraron tus otras sesiones.");
  }

  return (
    <form onSubmit={onSubmit} className="max-w-xl space-y-4">
      <h2 className="text-lg font-semibold">Tu contraseña</h2>
      <Field label="Contraseña actual">
        <TextInput name="currentPassword" type="password" autoComplete="current-password" required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nueva contraseña" hint={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}>
          <TextInput name="newPassword" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} />
        </Field>
        <Field label="Repite la nueva">
          <TextInput name="confirm" type="password" autoComplete="new-password" required />
        </Field>
      </div>
      <FormMessage error={error} ok={ok} />
      <Button type="submit" busy={busy}>{busy ? "Cambiando…" : "Cambiar contraseña"}</Button>
    </form>
  );
}
