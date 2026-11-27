"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, inputClass } from "@/components/form";
import { ListBox } from "@/components/ui";
import { saveHoursAction } from "./actions";

type Range = { start: string; end: string };
type Rule = { weekday: number; startTime: string; endTime: string };

// Lunes primero (como se lee una semana de trabajo); weekday 0 = domingo.
const DAYS = [
  { weekday: 1, label: "Lunes" },
  { weekday: 2, label: "Martes" },
  { weekday: 3, label: "Miércoles" },
  { weekday: 4, label: "Jueves" },
  { weekday: 5, label: "Viernes" },
  { weekday: 6, label: "Sábado" },
  { weekday: 0, label: "Domingo" },
];

export function HoursEditor({ resourceId, rules }: { resourceId: string; rules: Rule[] }) {
  const [state, action] = useActionState(saveHoursAction, {});
  const [week, setWeek] = useState<Record<number, Range[]>>(() => {
    const initial: Record<number, Range[]> = {};
    for (const d of DAYS) {
      initial[d.weekday] = rules
        .filter((r) => r.weekday === d.weekday)
        .sort((a, b) => a.startTime.localeCompare(b.startTime))
        .map((r) => ({ start: r.startTime.slice(0, 5), end: r.endTime.slice(0, 5) }));
    }
    return initial;
  });

  const update = (weekday: number, ranges: Range[]) => setWeek((w) => ({ ...w, [weekday]: ranges }));
  const serialized = JSON.stringify(
    DAYS.flatMap((d) => week[d.weekday].map((r) => ({ weekday: d.weekday, startTime: r.start, endTime: r.end }))),
  );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="resourceId" value={resourceId} />
      <input type="hidden" name="rules" value={serialized} />
      <ListBox>
        {DAYS.map((d) => {
          const ranges = week[d.weekday];
          const open = ranges.length > 0;
          return (
            <li key={d.weekday} className="flex flex-wrap items-start gap-3 p-3">
              <label className="flex w-32 items-center gap-2 pt-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={open}
                  onChange={(e) => update(d.weekday, e.target.checked ? [{ start: "09:00", end: "18:00" }] : [])}
                />
                {d.label}
              </label>
              <div className="flex-1 space-y-2">
                {!open ? <p className="pt-2 text-sm text-muted">Cerrado</p> : null}
                {ranges.map((r, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="time"
                      aria-label={`${d.label}: abre`}
                      value={r.start}
                      onChange={(e) => update(d.weekday, ranges.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))}
                      className={`${inputClass} w-32`}
                      required
                    />
                    <span className="text-sm text-muted">a</span>
                    <input
                      type="time"
                      aria-label={`${d.label}: cierra`}
                      value={r.end}
                      onChange={(e) => update(d.weekday, ranges.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))}
                      className={`${inputClass} w-32`}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => update(d.weekday, ranges.filter((_, j) => j !== i))}
                      className="rounded px-2 text-sm text-muted hover:opacity-100"
                      aria-label="Quitar tramo"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                {open && ranges.length < 4 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const last = ranges[ranges.length - 1];
                      update(d.weekday, [...ranges, { start: last?.end ?? "15:00", end: "19:00" }]);
                    }}
                    className="text-sm text-brand-ink hover:underline"
                  >
                    + Agregar tramo (p. ej. turno tarde)
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ListBox>
      <FormMessage error={state.error} ok={state.ok ? "Horario guardado." : undefined} />
      <SubmitButton>Guardar horario</SubmitButton>
    </form>
  );
}
