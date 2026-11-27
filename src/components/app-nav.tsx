"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";

export type NavLink = { href: string; label: string; badge?: number };
export type NextAppointment = { when: string; title: string; subtitle: string; href: string } | null;

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/* Iconos de trazo (heredan el color del texto). */
const ICONS: Record<string, ReactNode> = {
  "/": <path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10" />,
  "/agenda": <path d="M7 3v3m10-3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />,
  "/bandeja": <path d="M4 5h16v11H8l-4 4V5Z" />,
  "/contactos": <path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm10 8.5v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.65a3.5 3.5 0 0 1 0 6.7" />,
  "/pipeline": <path d="M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z" />,
  "/simulador": <path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 15h2" />,
  "/conocimiento": <path d="M12 6.5C10 5 7.5 4.5 4 4.5v13.5c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .5-8 2Zm0 0V20" />,
  "/settings": <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4.9a7.5 7.5 0 0 0-2-1.2L14.5 3h-5l-.4 2.5a7.5 7.5 0 0 0-2 1.2l-2.4-.9-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-.9a7.5 7.5 0 0 0 2 1.2l.4 2.5h5l.4-2.5a7.5 7.5 0 0 0 2-1.2l2.4.9 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z" />,
  "/status": <path d="M3 12h4l3-7 4 14 3-7h4" />,
  search: <path d="m20 20-4.2-4.2M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z" />,
  bell: <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Zm4 10.5a2 2 0 0 0 4 0" />,
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  alert: <path d="M12 9v4m0 3.5h.01M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />,
  spark: <path d="M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
};

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name] ?? ICONS.more}
    </svg>
  );
}

function Count({ n, className = "" }: { n?: number; className?: string }) {
  if (!n) return null;
  return <span className={`ml-auto min-w-5 rounded-full bg-brand px-1.5 text-center text-xs font-semibold leading-5 text-brand-fg ${className}`}>{n}</span>;
}

/** Escritorio: barra lateral oscura con la sección activa como "píldora" del color de marca. */
export function Sidebar({
  business,
  main,
  tools,
  next,
}: {
  business: { name: string; initial: string };
  main: NavLink[];
  tools: NavLink[];
  next: NextAppointment;
}) {
  const pathname = usePathname();
  const item = (l: NavLink) => {
    const active = isActive(pathname, l.href);
    return (
      <li key={l.href}>
        <Link
          href={l.href}
          aria-current={active ? "page" : undefined}
          className={`press group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${
            active ? "bg-brand font-medium text-brand-fg shadow-soft" : "text-sidebar-muted hover:bg-white/[0.06] hover:text-sidebar-fg"
          }`}
        >
          <span className={`transition-transform duration-300 ${active ? "" : "group-hover:translate-x-0.5"}`}>
            <Icon name={l.href} />
          </span>
          {l.label}
          <Count n={l.badge} className={active ? "bg-brand-fg text-brand" : ""} />
        </Link>
      </li>
    );
  };

  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-6 bg-sidebar p-4 text-sidebar-fg lg:flex">
      <Link href="/" className="flex items-center gap-3 px-2 pt-2">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-brand text-base font-bold text-brand-fg shadow-soft">
          {business.initial}
        </span>
        <span className="truncate text-[15px] font-semibold">{business.name}</span>
      </Link>

      <form action="/contactos" role="search" className="relative">
        <label htmlFor="sidebar-search" className="sr-only">Buscar contactos</label>
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sidebar-muted">
          <Icon name="search" size={16} />
        </span>
        <input
          id="sidebar-search"
          name="q"
          placeholder="Buscar contactos…"
          className="w-full rounded-xl border border-white/10 bg-white/[0.06] py-2.5 pl-9 pr-3 text-sm text-sidebar-fg outline-none transition placeholder:text-sidebar-muted focus:border-brand focus:bg-white/[0.09]"
        />
      </form>

      <nav aria-label="Principal" className="flex flex-1 flex-col gap-6 overflow-y-auto">
        <div>
          <p className="mb-2 px-3 text-[11px] font-medium uppercase tracking-[0.12em] text-sidebar-muted">Menú principal</p>
          <ul className="space-y-1">{main.map(item)}</ul>
        </div>
        <div>
          <p className="mb-2 px-3 text-[11px] font-medium uppercase tracking-[0.12em] text-sidebar-muted">Herramientas</p>
          <ul className="space-y-1">{tools.map(item)}</ul>
        </div>
      </nav>

      <div className="border-t border-white/10 pt-3">
        <ThemeToggle tone="sidebar" />
      </div>

      {next ? (
        <Link href={next.href} className="lift block rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10 hover:bg-white/[0.09]">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-sidebar-muted">Próxima cita</p>
          <p className="mt-2 truncate font-semibold">{next.title}</p>
          <p className="truncate text-sm text-sidebar-muted">{next.subtitle}</p>
          <div className="mt-3 flex items-center justify-between">
            <span className="rounded-full bg-brand px-2.5 py-0.5 text-xs font-medium text-brand-fg">{next.when}</span>
            <span className="grid size-7 place-items-center rounded-full bg-brand text-brand-fg">
              <Icon name="arrow" size={14} />
            </span>
          </div>
        </Link>
      ) : null}
    </aside>
  );
}

/** Móvil: barra inferior con lo principal y un menú "Más" con el resto. */
export function MobileNav({ primary, more }: { primary: NavLink[]; more: NavLink[] }) {
  const pathname = usePathname();
  // Se abre "para esta ruta": al navegar, la ruta cambia y el menú se cierra solo.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === pathname;
  const moreActive = more.some((l) => isActive(pathname, l.href));

  return (
    <div className="lg:hidden">
      {open ? (
        <>
          <button type="button" aria-label="Cerrar menú" className="animate-fade fixed inset-0 z-40 cursor-default bg-black/40 backdrop-blur-[2px]" onClick={() => setOpenFor(null)} />
          <div id="more-menu" className="animate-pop fixed inset-x-3 bottom-[5.5rem] z-50 rounded-3xl border border-line bg-surface p-2 shadow-lift">
            {more.map((l) => {
              const active = isActive(pathname, l.href);
              return (
                <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined} className={`press flex items-center gap-3 rounded-2xl px-4 py-3 ${active ? "bg-brand font-medium text-brand-fg" : "hover:bg-surface-2"}`}>
                  <Icon name={l.href} />
                  {l.label}
                  <Count n={l.badge} />
                </Link>
              );
            })}
            <div className="mt-1 border-t border-line pt-1">
              <ThemeToggle tone="menu" />
            </div>
          </div>
        </>
      ) : null}
      <nav aria-label="Principal" className="fixed inset-x-3 bottom-3 z-50 rounded-3xl bg-sidebar p-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] text-sidebar-fg shadow-lift">
        <ul className="flex">
          {primary.map((l) => {
            const active = isActive(pathname, l.href);
            return (
              <li key={l.href} className="flex-1">
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`press relative flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] ${active ? "bg-brand font-medium text-brand-fg" : "text-sidebar-muted"}`}
                >
                  <Icon name={l.href} />
                  {l.label}
                  {l.badge ? (
                    <span className={`absolute right-[22%] top-1 min-w-4 rounded-full px-1 text-center text-[10px] font-semibold leading-4 ${active ? "bg-brand-fg text-brand" : "bg-brand text-brand-fg"}`}>{l.badge}</span>
                  ) : null}
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button
              type="button"
              aria-expanded={open}
              aria-controls="more-menu"
              onClick={() => setOpenFor(open ? null : pathname)}
              className={`press flex w-full flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] ${open || moreActive ? "bg-white/10 font-medium text-sidebar-fg" : "text-sidebar-muted"}`}
            >
              <Icon name="more" />
              Más
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}

/** Re-monta el contenido en cada cambio de página para que entre con una animación suave. */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="animate-enter">
      {children}
    </div>
  );
}
