"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";
import { PHONE_HINT } from "@/lib/phone";
import type { NichePack } from "@/niche/schema";
import { createContactAction, updateContactAction } from "./actions";

type Contact = {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  notes: string | null;
  stageId: string | null;
  agentEnabled: boolean;
  customFields: Record<string, unknown>;
};

type Props = {
  contact?: Contact;
  stages?: { id: string; name: string }[];
  customFields: NichePack["custom_fields"];
};

export function ContactForm({ contact, stages = [], customFields }: Props) {
  const [state, action] = useActionState(contact ? updateContactAction : createContactAction, {});
  const cf = contact?.customFields ?? {};

  return (
    <form action={action} className="space-y-4">
      {contact ? <input type="hidden" name="id" value={contact.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre">
          <TextInput name="fullName" defaultValue={contact?.fullName ?? ""} required maxLength={120} />
        </Field>
        <Field label="Teléfono" hint={PHONE_HINT}>
          <TextInput name="phone" type="tel" inputMode="tel" defaultValue={contact?.phone ?? ""} />
        </Field>
        <Field label="Correo">
          <TextInput name="email" type="email" defaultValue={contact?.email ?? ""} />
        </Field>
        <Field label="Fecha de nacimiento">
          <TextInput name="birthDate" type="date" min="1900-01-01" defaultValue={contact?.birthDate ?? ""} />
        </Field>
        {contact ? (
          <Field label="Etapa">
            <select name="stageId" defaultValue={contact.stageId ?? ""} className={inputClass}>
              <option value="">Sin etapa</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </Field>
        ) : null}
        {customFields.map((def) => {
          const name = `cf_${def.key}`;
          const value = cf[def.key];
          if (def.type === "boolean") {
            return (
              <label key={def.key} className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" name={name} defaultChecked={value === true} /> {def.label}
              </label>
            );
          }
          if (def.type === "select") {
            return (
              <Field key={def.key} label={def.label}>
                <select name={name} defaultValue={typeof value === "string" ? value : ""} className={inputClass} required={def.required}>
                  <option value="">—</option>
                  {def.options?.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </Field>
            );
          }
          return (
            <Field key={def.key} label={def.label}>
              <TextInput
                name={name}
                type={def.type === "number" ? "number" : def.type === "date" ? "date" : "text"}
                defaultValue={value === undefined || value === null ? "" : String(value)}
                required={def.required}
              />
            </Field>
          );
        })}
      </div>
      <Field label="Notas internas">
        <textarea name="notes" rows={3} maxLength={5000} defaultValue={contact?.notes ?? ""} className={inputClass} />
      </Field>
      {contact ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="agentEnabled" defaultChecked={contact.agentEnabled} />
          El agente de IA puede responderle
        </label>
      ) : null}
      <FormMessage error={state.error} ok={state.ok ? "Guardado." : undefined} />
      <SubmitButton>{contact ? "Guardar cambios" : "Crear contacto"}</SubmitButton>
    </form>
  );
}
