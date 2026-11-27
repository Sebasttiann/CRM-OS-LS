/**
 * Piezas visuales compartidas. TODO el estilo repetido vive aquí: el rediseño (fase de
 * diseño, ver docs/ESPECIFICACION.md punto 9) se hace cambiando este archivo, no cada pantalla.
 *
 * Sin "use client": sirven en componentes de servidor y de cliente.
 */
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/** Une clases ignorando vacíos. */
export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

/* ───────── Botones ───────── */

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-brand font-medium text-brand-fg shadow-soft hover:brightness-105 hover:shadow-lift",
  secondary: "border border-line bg-surface hover:bg-surface-2",
  danger:
    "border border-red-300 bg-surface text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950",
  ghost: "opacity-70 hover:opacity-100 hover:underline",
};
const SIZE: Record<ButtonSize, string> = {
  sm: "rounded-lg px-2.5 py-1 text-xs",
  md: "rounded-xl px-3.5 py-2 text-sm",
  lg: "rounded-xl px-4 py-2.5 text-sm",
};

export function buttonClass({ variant = "primary", size = "md" }: { variant?: ButtonVariant; size?: ButtonSize } = {}) {
  return cx("press inline-flex items-center justify-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-60", VARIANT[variant], SIZE[size]);
}

/** Enlace con aspecto de botón. */
export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link {...props} className={cx(buttonClass({ variant, size }), className)} />;
}

/* ───────── Chips de filtro ───────── */

export function Chip({ active, className, ...props }: ComponentProps<typeof Link> & { active?: boolean }) {
  return (
    <Link
      {...props}
      aria-current={active ? "true" : undefined}
      className={cx(
        "press rounded-full border px-3.5 py-1.5",
        active ? "border-brand bg-brand text-brand-fg shadow-soft" : "border-line bg-surface hover:bg-surface-2",
        className,
      )}
    />
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2 text-sm">{children}</div>;
}

/* ───────── Etiquetas ───────── */

export type Tone = "neutral" | "blue" | "green" | "amber" | "red";

const BADGE: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted ring-1 ring-line ring-inset",
  blue: "bg-brand/15 text-foreground",
  green: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  red: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", BADGE[tone], className)}>{children}</span>;
}

/* ───────── Avisos ───────── */

const NOTICE: Record<Exclude<Tone, "blue" | "neutral"> | "info", string> = {
  info: "bg-surface-2 ring-1 ring-line ring-inset",
  green: "bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200",
  amber: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  red: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
};

export function Notice({
  tone = "info",
  role,
  className,
  children,
}: {
  tone?: keyof typeof NOTICE;
  role?: "alert" | "status";
  className?: string;
  children: ReactNode;
}) {
  return <p role={role} className={cx("animate-fade rounded-xl px-3.5 py-2.5 text-sm", NOTICE[tone], className)}>{children}</p>;
}

/** Caja punteada para "todavía no hay nada aquí". */
export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cx("rounded-2xl border border-dashed border-line bg-surface/60 p-5 text-sm text-muted", className)}>
      {children}
    </p>
  );
}

/* ───────── Contenedores ───────── */

export const cardClass = "rounded-2xl border border-line bg-surface p-5 shadow-soft";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={cx(cardClass, className)} />;
}

/** Lista con separadores (filas de contactos, conversaciones, bloqueos…). */
export function ListBox({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul
      {...props}
      className={cx("divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-soft", className)}
    />
  );
}

/* ───────── Textos ───────── */

/** Encabezado de página: volver, título, descripción y acciones a la derecha. */
export function PageHeader({
  title,
  description,
  back,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        {back ? (
          <Link href={back.href} className="text-sm text-muted hover:underline">
            ← {back.label}
          </Link>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.7rem]">{title}</h1>
        {description ? <p className="text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2 text-sm">{actions}</div> : null}
    </div>
  );
}

export function SectionTitle({ children, description }: { children: ReactNode; description?: ReactNode }) {
  return (
    <div>
      <h2 className="text-lg font-semibold">{children}</h2>
      {description ? <p className="text-sm text-muted">{description}</p> : null}
    </div>
  );
}

/** Texto secundario (fechas, ayudas, "sin datos"). */
export function Muted({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("text-sm text-muted", className)}>{children}</p>;
}
