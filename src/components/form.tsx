"use client";
/** Piezas pequeñas de formulario compartidas por login, asistente y ajustes. */
import { useFormStatus } from "react-dom";
import type { ComponentProps, ReactNode } from "react";
import { buttonClass, cx, Notice, type ButtonVariant } from "./ui";

export const inputClass =
  "w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition " +
  "placeholder:text-muted/70 hover:border-foreground/20 focus:border-brand focus:ring-4 focus:ring-brand/15";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export function TextInput(props: ComponentProps<"input">) {
  return <input {...props} className={`${inputClass} ${props.className ?? ""}`} />;
}

export function FormMessage({ error, ok, warning }: { error?: string; ok?: string; warning?: string }) {
  if (error) return <Notice tone="red" role="alert">{error}</Notice>;
  if (warning) return <Notice tone="amber" role="status">{warning}</Notice>;
  if (ok) return <Notice tone="green" role="status">{ok}</Notice>;
  return null;
}

/** Botón para <form action={...}>: se desactiva mientras se envía. */
export function SubmitButton({
  children,
  pending,
  variant = "primary",
}: {
  children: ReactNode;
  pending?: string;
  variant?: ButtonVariant;
}) {
  const status = useFormStatus();
  return (
    <button type="submit" disabled={status.pending} className={buttonClass({ variant, size: "lg" })}>
      {status.pending ? (pending ?? "Guardando…") : children}
    </button>
  );
}

/** Botón para formularios que se envían con onSubmit (cliente de better-auth). */
export function Button({
  busy,
  children,
  className,
  variant = "primary",
  ...rest
}: ComponentProps<"button"> & { busy?: boolean; variant?: ButtonVariant }) {
  return (
    <button {...rest} disabled={busy || rest.disabled} className={cx(buttonClass({ variant, size: "lg" }), className)}>
      {children}
    </button>
  );
}
