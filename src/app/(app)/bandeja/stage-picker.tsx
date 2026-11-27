"use client";

import { useOptimistic, useTransition } from "react";
import { cx } from "@/components/ui";
import { moveStageAction } from "../contactos/actions";

/** Etapas del pipeline como lista de opciones: un clic mueve al contacto (se ve al instante). */
export function StagePicker({ contactId, stages, current }: { contactId: string; stages: { id: string; name: string }[]; current: string | null }) {
  const [stageId, setStage] = useOptimistic(current);
  const [pending, startTransition] = useTransition();

  function pick(id: string) {
    if (id === stageId) return;
    startTransition(async () => {
      setStage(id);
      const form = new FormData();
      form.set("contactId", contactId);
      form.set("stageId", id);
      await moveStageAction(form);
    });
  }

  return (
    <ul role="radiogroup" aria-label="Etapa del pipeline" aria-busy={pending} className="space-y-0.5">
      {stages.map((s) => {
        const on = s.id === stageId;
        return (
          <li key={s.id}>
            <button
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => pick(s.id)}
              className={cx("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-2", on ? "font-medium text-brand-ink" : "text-muted")}
            >
              <span aria-hidden="true" className={cx("grid size-4 shrink-0 place-items-center rounded-full border transition-colors", on ? "border-brand bg-brand" : "border-line")}>
                {on ? <span className="size-1.5 rounded-full bg-brand-fg" /> : null}
              </span>
              {s.name}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
