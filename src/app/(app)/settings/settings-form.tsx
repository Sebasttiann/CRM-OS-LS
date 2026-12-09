"use client";

import { useActionState } from "react";
import { DEFAULT_RESCHEDULE_MIN_HOURS, type BookingPolicy } from "@/db/schema";
import { Field, FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";
import { saveSettingsAction } from "./actions";

type Props = {
  values: {
    name: string;
    timezone: string;
    currency: string;
    brandColor: string;
    policy: BookingPolicy;
  };
  timezones: string[];
};

export function SettingsForm({ values, timezones }: Props) {
  const [state, action] = useActionState(saveSettingsAction, {});

  return (
    <form action={action} className="max-w-xl space-y-8">
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Negocio</h2>
        <Field label="Nombre del negocio">
          <TextInput name="name" defaultValue={values.name} required minLength={2} maxLength={80} />
        </Field>
        <Field label="Zona horaria" hint="Si cambia, los horarios se calculan en la nueva zona.">
          <select name="timezone" defaultValue={values.timezone} className={inputClass}>
            {timezones.map((z) => (
              <option key={z} value={z}>{z}</option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Moneda (3 letras)">
            <TextInput name="currency" defaultValue={values.currency} required maxLength={3} />
          </Field>
          <Field label="Color de marca">
            <TextInput name="brandColor" type="color" defaultValue={values.brandColor} className="h-10 p-1" />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Reglas para agendar</h2>
        <Field label="Intervalo entre horarios ofrecidos (minutos)">
          <select name="slot_step_min" defaultValue={values.policy.slot_step_min} className={inputClass}>
            {[5, 10, 15, 20, 30, 60].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Aviso mínimo (horas)">
            <TextInput name="min_notice_hours" type="number" min={0} max={168} defaultValue={values.policy.min_notice_hours} required />
          </Field>
          <Field label="Reservar hasta (días)">
            <TextInput name="booking_window_days" type="number" min={1} max={365} defaultValue={values.policy.booking_window_days} required />
          </Field>
          <Field label="Cancelar hasta (horas antes)">
            <TextInput name="cancel_min_hours" type="number" min={0} max={168} defaultValue={values.policy.cancel_min_hours} required />
          </Field>
          <Field label="Reagendar hasta (horas antes)">
            <TextInput name="reschedule_min_hours" type="number" min={0} max={168} defaultValue={values.policy.reschedule_min_hours ?? DEFAULT_RESCHEDULE_MIN_HOURS} required />
          </Field>
        </div>
      </section>

      <FormMessage error={state.error} ok={state.ok ? "Cambios guardados." : undefined} />
      <SubmitButton>Guardar cambios</SubmitButton>
    </form>
  );
}
