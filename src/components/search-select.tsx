"use client";

import { useId, useMemo, useRef, useState } from "react";
import { inputClass } from "./form";

export type SearchOption = { value: string; label: string; pinned?: boolean };

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const MAX_SHOWN = 50;

/**
 * Selector con búsqueda (patrón "combobox" de ARIA): escribes para filtrar, flechas para moverte,
 * Enter elige, Escape cierra. Sin dependencias. Envía el valor elegido en un <input hidden>.
 * Las opciones `pinned` (p. ej. "+ Nuevo") se muestran siempre.
 */
export function SearchSelect({
  name,
  options,
  value,
  onChange,
  placeholder = "Buscar…",
  ariaLabel,
}: {
  name: string;
  options: SearchOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const selected = options.find((o) => o.value === value);
  const { shown, hiddenCount } = useMemo(() => {
    const q = fold(query.trim());
    const pinned = options.filter((o) => o.pinned);
    const matches = options.filter((o) => !o.pinned && (!q || fold(o.label).includes(q)));
    // hiddenCount: coincidencias que no caben en la lista (no las que no coinciden).
    return { shown: [...pinned, ...matches.slice(0, MAX_SHOWN)], hiddenCount: Math.max(0, matches.length - MAX_SHOWN) };
  }, [options, query]);

  function choose(option: SearchOption) {
    onChange(option.value);
    setQuery("");
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActive((i) => (e.key === "ArrowDown" ? Math.min(i + 1, shown.length - 1) : Math.max(i - 1, 0)));
    } else if (e.key === "Enter" && open) {
      e.preventDefault(); // no enviar el formulario mientras se elige
      if (shown[active]) choose(shown[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <input type="hidden" name={name} value={value} />
      <input
        ref={inputRef}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        className={inputClass}
        placeholder={selected && !open ? selected.label : placeholder}
        value={open ? query : (selected?.label ?? "")}
        onFocus={() => {
          setOpen(true);
          setActive(0);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          // Al escribir, la opción activa es la primera coincidencia (después de las fijas).
          setActive(options.filter((o) => o.pinned).length);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {open ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto animate-pop rounded-2xl border border-line bg-surface p-1.5 shadow-lift"
        >
          {shown.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={o.value === value}
              // mousedown (y no click) para elegir antes de que el input pierda el foco
              onMouseDown={(e) => {
                e.preventDefault();
                choose(o);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer rounded-lg px-3 py-2 text-sm ${i === active ? "bg-brand/15" : ""} ${o.pinned ? "font-medium text-brand-ink" : ""}`}
            >
              {o.label}
            </li>
          ))}
          {shown.length === 0 ? <li className="px-3 py-2 text-sm text-muted">Sin resultados</li> : null}
          {hiddenCount > 0 ? <li className="px-3 py-2 text-xs text-muted">y {hiddenCount} más: sigue escribiendo para acotar</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
