"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * En pantallas angostas la semana no cabe: al abrir, se desplaza hasta hoy (la columna marcada con
 * `data-today`) en vez de empezar siempre en lunes.
 */
export function WeekScroll({ weekKey, children }: { weekKey: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    const today = box?.querySelector<HTMLElement>("[data-today]");
    // Se descuenta la columna de horas, que queda fija a la izquierda.
    if (!box || !today) return;
    const hours = box.querySelector<HTMLElement>("[data-hours]")?.offsetWidth ?? 0;
    box.scrollLeft += today.getBoundingClientRect().left - box.getBoundingClientRect().left - hours;
  }, [weekKey]);
  return (
    <div ref={ref} className="overflow-x-auto">
      {children}
    </div>
  );
}
