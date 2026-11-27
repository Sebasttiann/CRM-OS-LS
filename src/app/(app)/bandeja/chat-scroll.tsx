"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Zona de mensajes con scroll: baja al último mensaje al abrir y cuando llega uno nuevo. */
export function ChatScroll({ count, resetKey, children }: { count: number; resetKey: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opened = lastKey.current !== resetKey;
    lastKey.current = resetKey;
    // Al abrir siempre baja; con mensajes nuevos solo si ya estabas cerca del final.
    const nearEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (opened || nearEnd) el.scrollTo({ top: el.scrollHeight, behavior: opened ? "auto" : "smooth" });
  }, [count, resetKey]);
  return (
    <div ref={ref} className="min-h-0 flex-1 overflow-y-auto bg-surface-2/50 px-4 py-4 sm:px-6">
      {children}
    </div>
  );
}
