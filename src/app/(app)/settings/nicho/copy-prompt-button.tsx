"use client";

import { useState } from "react";
import { buttonClass } from "@/components/ui";

/** Copia al portapapeles las instrucciones para pegarlas en ChatGPT, Claude, etc. */
export function CopyPromptButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 4000);
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={copy} className={buttonClass({ variant: "secondary", size: "lg" })}>
        {state === "copied" ? "¡Copiado!" : "Copiar instrucciones para mi IA"}
      </button>
      {state === "failed" ? (
        <p className="text-sm text-red-600">No se pudo copiar automáticamente. Selecciona el texto de abajo y cópialo.</p>
      ) : null}
      {state === "failed" ? (
        <textarea readOnly rows={6} value={text} className="w-full rounded-lg border border-line bg-transparent p-2 font-mono text-xs" />
      ) : null}
    </div>
  );
}
