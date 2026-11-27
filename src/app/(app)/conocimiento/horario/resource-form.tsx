"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, TextInput } from "@/components/form";
import { saveResourceAction } from "./actions";

/** Renombrar la agenda actual o crear una nueva (otro profesional, otra sala…). */
export function ResourceForm({ id, name, professionalWord }: { id?: string; name?: string; professionalWord: string }) {
  const [state, action] = useActionState(saveResourceAction, {});
  return (
    <form action={action} className="flex flex-wrap items-start gap-2">
      {id ? <input type="hidden" name="id" value={id} /> : null}
      <TextInput
        name="name"
        defaultValue={name}
        required
        minLength={2}
        maxLength={80}
        placeholder={id ? undefined : `Nombre del ${professionalWord.toLowerCase()} o sala`}
        aria-label={id ? "Nombre de la agenda" : "Nombre de la nueva agenda"}
        className="w-64"
      />
      <SubmitButton>{id ? "Renombrar" : "Crear agenda"}</SubmitButton>
      <div className="w-full">
        <FormMessage error={state.error} ok={state.ok ? (id ? "Nombre guardado." : "Agenda creada.") : undefined} />
      </div>
    </form>
  );
}
