"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Número que "cuenta" desde 0 al aparecer (0,7 s, suavizado). Si el sistema pide menos
 * movimiento, muestra el valor final directamente.
 */
export function AnimatedNumber({ value, format }: { value: number; format?: "money" }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = from.current;
    if (reduce || start === value) {
      from.current = value;
      const id = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(id);
    }
    const t0 = performance.now();
    const duration = 700;
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      setShown(start + (value - start) * eased);
      if (p < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  const text =
    format === "money"
      ? new Intl.NumberFormat("es", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(shown)
      : Math.round(shown).toLocaleString("es");
  return <span className="tabular-nums">{text}</span>;
}
