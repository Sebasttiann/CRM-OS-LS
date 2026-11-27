"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, TextInput } from "@/components/form";
import { cardClass, cx } from "@/components/ui";
import { saveServiceAction } from "./actions";

type Service = {
  id: string;
  name: string;
  description: string | null;
  durationMin: number;
  bufferMin: number;
  priceCents: number | null;
  active: boolean;
  bookableByAgent: boolean;
};

export function ServiceForm({ service, currency }: { service?: Service; currency: string }) {
  const [state, action] = useActionState(saveServiceAction, {});
  const isNew = !service;
  return (
    <form action={action} className={cx(cardClass, "space-y-3", service && !service.active && "border-dashed opacity-70")}>
      {service ? <input type="hidden" name="id" value={service.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr]">
        <Field label="Nombre">
          <TextInput name="name" defaultValue={service?.name} required minLength={2} maxLength={80} />
        </Field>
        <Field label="Duración (min)">
          <TextInput name="durationMin" type="number" min={5} max={480} step={5} defaultValue={service?.durationMin ?? 30} required />
        </Field>
        <Field label="Margen después (min)">
          <TextInput name="bufferMin" type="number" min={0} max={240} step={5} defaultValue={service?.bufferMin ?? 0} required />
        </Field>
        <Field label={`Precio (${currency})`}>
          <TextInput name="price" inputMode="decimal" defaultValue={service?.priceCents != null ? (service.priceCents / 100).toString() : ""} placeholder="Opcional" />
        </Field>
      </div>
      <Field label="Descripción (el agente la usa para explicar el servicio)">
        <TextInput name="description" defaultValue={service?.description ?? ""} maxLength={500} />
      </Field>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="active" defaultChecked={service?.active ?? true} /> Activo
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="bookableByAgent" defaultChecked={service?.bookableByAgent ?? true} /> El agente puede agendarlo
        </label>
        <div className="ml-auto">
          <SubmitButton>{isNew ? "Crear servicio" : "Guardar"}</SubmitButton>
        </div>
      </div>
      <FormMessage error={state.error} ok={state.ok ? (isNew ? "Servicio creado." : "Guardado.") : undefined} />
    </form>
  );
}
