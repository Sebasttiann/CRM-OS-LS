"use client";

import { useActionState, useState } from "react";
import { Field, FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";
import { SearchSelect } from "@/components/search-select";
import { bookAction } from "../actions";

type Props = {
  serviceId: string;
  slots: { value: string; label: string }[];
  contacts: { id: string; label: string }[];
  contactWord: string;
  defaultContactId?: string;
};

export function BookForm({ serviceId, slots, contacts, contactWord, defaultContactId }: Props) {
  const [state, action] = useActionState(bookAction, {});
  const [contactId, setContactId] = useState(defaultContactId ?? (contacts.length ? "" : "new"));

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="serviceId" value={serviceId} />

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Horario</legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
          {slots.map((s, i) => (
            <label key={s.value} className="cursor-pointer">
              <input type="radio" name="slot" value={s.value} required defaultChecked={i === 0 && slots.length === 1} className="peer sr-only" />
              <span className="block rounded-lg border border-line px-2 py-2.5 text-center text-sm transition-colors hover:bg-surface-2 peer-checked:border-brand peer-checked:bg-brand peer-checked:text-brand-fg peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40">
                {s.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">{contactWord}</legend>
        <SearchSelect
          name="contactId"
          ariaLabel={`Buscar ${contactWord.toLowerCase()} por nombre o teléfono`}
          placeholder={`Buscar ${contactWord.toLowerCase()} por nombre o teléfono…`}
          value={contactId}
          onChange={setContactId}
          options={[
            { value: "new", label: `+ Nuevo ${contactWord.toLowerCase()} (no está en la lista)`, pinned: true },
            ...contacts.map((c) => ({ value: c.id, label: c.label })),
          ]}
        />
        {contactId === "new" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre">
              <TextInput name="newName" required maxLength={120} />
            </Field>
            <Field label="Teléfono (opcional)" hint="Con código de país, p. ej. +51 999 888 777">
              <TextInput name="newPhone" type="tel" inputMode="tel" />
            </Field>
          </div>
        ) : null}
      </fieldset>

      <Field label="Notas (opcional)">
        <textarea name="notes" rows={2} maxLength={1000} className={inputClass} />
      </Field>

      <FormMessage error={state.error} />
      <SubmitButton pending="Agendando…">Agendar</SubmitButton>
    </form>
  );
}
