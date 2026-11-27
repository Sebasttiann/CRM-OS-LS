"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/conocimiento", label: "Preguntas frecuentes" },
  { href: "/conocimiento/documentos", label: "Documentos y textos" },
  { href: "/conocimiento/tablas", label: "Tablas" },
  { href: "/conocimiento/servicios", label: "Servicios" },
  { href: "/conocimiento/horario", label: "Horario y bloqueos" },
] as const;

export function KnowledgeTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Secciones" className="-mx-1 flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1 text-sm shadow-soft sm:mx-0 sm:inline-flex">
      {TABS.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`press whitespace-nowrap rounded-xl px-3.5 py-2 ${active ? "bg-brand font-medium text-brand-fg shadow-soft" : "text-muted hover:bg-surface-2 hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
