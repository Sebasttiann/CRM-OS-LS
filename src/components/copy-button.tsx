"use client";

import { useState } from "react";
import { buttonClass } from "./ui";

/** Copia `text` al portapapeles. Si el navegador no lo permite, muestra el texto para copiarlo a mano. */
export function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState((s) => (s === "copied" ? "idle" : s)), 4000);
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={copy} className={buttonClass({ variant: "secondary" })}>
        {state === "copied" ? "¡Copiado!" : label}
      </button>
      {state === "failed" ? (
        <p className="text-sm text-red-600 dark:text-red-400">No se pudo copiar automáticamente. Selecciona el texto y cópialo a mano.</p>
      ) : null}
    </div>
  );
}
