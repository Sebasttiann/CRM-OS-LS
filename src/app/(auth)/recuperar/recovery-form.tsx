"use client";

import Link from "next/link";
import { startTransition, useActionState, type FormEvent } from "react";
import { Button, Field, FormMessage, TextInput } from "@/components/form";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import type { RecoveryStatus } from "@/lib/recovery";
import { recoverPasswordAction } from "./actions";

const linkClass = "font-medium text-brand-ink underline underline-offset-2";

function Steps({ status }: { status: Exclude<RecoveryStatus, "ready"> }) {
  return (
    <div className="space-y-3 text-sm">
      {status === "used" ? <FormMessage warning="El código que está en el servidor ya se usó. Cámbialo por uno nuevo." /> : null}
      {status === "short" ? <FormMessage warning="El código que está en el servidor es muy corto. Usa uno generado." /> : null}
      <p>Para crear una contraseña nueva necesitas entrar al servidor donde está instalado el CRM.</p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          Genera un <code>RECOVERY_CODE</code> en el{" "}
          <a href="/secretos.html" target="_blank" rel="noreferrer" className={linkClass}>
            generador de secretos
          </a>{" "}
          y cópialo.
        </li>
        <li>
          Agrégalo como variable de entorno llamada <code>RECOVERY_CODE</code>. En Vercel: Settings → Environment Variables. En un
          servidor: en el archivo <code>.env</code> (en tu PC, <code>.env.local</code>).
        </li>
        <li>Vuelve a desplegar o reinicia la aplicación.</li>
        <li>Recarga esta página y aparecerá el formulario.</li>
      </ol>
      <p className="text-muted">Si otra persona instaló el CRM, pídele que haga estos pasos.</p>
    </div>
  );
}

export function RecoveryForm({ status }: { status: RecoveryStatus }) {
  const [state, action, pending] = useActionState(recoverPasswordAction, {});

  // Se envía a mano para que, si hay un error, no se borre lo ya escrito.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  }

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-semibold tracking-tight">Recuperar acceso</h2>
      {state.ok ? (
        <>
          <FormMessage ok="Contraseña cambiada. Se cerraron las sesiones abiertas." />
          <p className="text-sm">
            Ahora <strong>borra la variable <code>RECOVERY_CODE</code></strong> del servidor. El código ya no sirve.
          </p>
        </>
      ) : status !== "ready" ? (
        <Steps status={status} />
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Código de recuperación" hint="El valor que pusiste en RECOVERY_CODE.">
            <TextInput name="code" type="password" autoComplete="off" required autoFocus />
          </Field>
          <Field label="Correo de tu cuenta">
            <TextInput name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label="Nueva contraseña" hint={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}>
            <TextInput name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} />
          </Field>
          <Field label="Repite la nueva">
            <TextInput name="confirm" type="password" autoComplete="new-password" required />
          </Field>
          <FormMessage error={state.error} />
          <Button type="submit" busy={pending} className="w-full">
            {pending ? "Cambiando…" : "Cambiar contraseña"}
          </Button>
        </form>
      )}
      <p className="text-center text-sm">
        <Link href="/login" className={linkClass}>
          Volver a iniciar sesión
        </Link>
      </p>
    </div>
  );
}
