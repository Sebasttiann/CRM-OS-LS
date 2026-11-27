"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";
import { cardClass, cx } from "@/components/ui";
import { addTimeOffAction } from "./actions";

export function TimeOffForm({ resources, defaultDay }: { resources: { id: string; name: string }[]; defaultDay: string }) {
  const [state, action] = useActionState(addTimeOffAction, {});
  return (
    <form action={action} className={cx(cardClass, "space-y-3")}>
      <h3 className="font-medium">Agregar bloqueo</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Desde">
          <TextInput type="datetime-local" name="startsAt" defaultValue={`${defaultDay}T00:00`} required />
        </Field>
        <Field label="Hasta">
          <TextInput type="datetime-local" name="endsAt" defaultValue={`${defaultDay}T23:59`} required />
        </Field>
        <Field label="Afecta a">
          <select name="resourceId" defaultValue="all" className={inputClass}>
            <option value="all">Todo el negocio</option>
            {resources.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Motivo (opcional)">
          <TextInput name="reason" maxLength={120} placeholder="Feriado, vacaciones, capacitación…" />
        </Field>
      </div>
      <FormMessage error={state.error} warning={state.warning} ok={state.ok ? "Bloqueo creado." : undefined} />
      <SubmitButton>Bloquear</SubmitButton>
    </form>
  );
}
