"use client";

import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

/** El tema vive en <html data-theme>; se observa ese atributo (lo cambian el botón y el script). */
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const getSnapshot = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
const getServerSnapshot = (): Theme => "light";

function toggleTheme(current: Theme) {
  const next: Theme = current === "dark" ? "light" : "dark";
  const root = document.documentElement;
  root.dataset.themeAnim = ""; // activa la transición suave de colores (ver globals.css)
  root.dataset.theme = next;
  try {
    localStorage.setItem("theme", next);
  } catch {
    // Sin almacenamiento (modo privado): el cambio vale solo para esta visita.
  }
  window.setTimeout(() => delete root.dataset.themeAnim, 400);
}

const sun = (
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4" />
  </>
);
const moon = <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />;

function Glyph({ children, size = 14 }: { children: React.ReactNode; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/**
 * Interruptor claro/oscuro. `tone="sidebar"` para la barra lateral (siempre oscura);
 * `tone="menu"` para el menú móvil (sobre una tarjeta).
 */
export function ThemeToggle({ tone = "sidebar" }: { tone?: "sidebar" | "menu" }) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const dark = theme === "dark";
  const sidebar = tone === "sidebar";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Modo oscuro"
      onClick={() => toggleTheme(theme)}
      className={`press group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${
        sidebar ? "text-sidebar-muted hover:bg-white/[0.06] hover:text-sidebar-fg" : "hover:bg-surface-2"
      }`}
    >
      <span className="relative grid size-5 place-items-center">
        <span className={`absolute transition-all duration-300 ${dark ? "rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100"}`}>
          <Glyph size={20}>{sun}</Glyph>
        </span>
        <span className={`absolute transition-all duration-300 ${dark ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-0 opacity-0"}`}>
          <Glyph size={20}>{moon}</Glyph>
        </span>
      </span>
      <span>Modo oscuro</span>
      <span
        aria-hidden="true"
        className={`relative ml-auto h-6 w-11 shrink-0 rounded-full transition-colors duration-300 ${
          dark ? "bg-brand" : sidebar ? "bg-white/15" : "bg-foreground/20"
        }`}
      >
        <span
          className={`absolute left-0.5 top-0.5 grid size-5 place-items-center rounded-full bg-white text-neutral-700 shadow-soft transition-transform duration-300 [transition-timing-function:var(--ease-spring)] ${
            dark ? "translate-x-5" : "translate-x-0"
          }`}
        >
          <Glyph>{dark ? moon : sun}</Glyph>
        </span>
      </span>
    </button>
  );
}
