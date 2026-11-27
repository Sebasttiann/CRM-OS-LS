"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormMessage, SubmitButton, inputClass } from "@/components/form";
import { addNoteAction } from "./actions";

export function NoteForm({ contactId }: { contactId: string }) {
  const [state, action] = useActionState(addNoteAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2">
      <input type="hidden" name="contactId" value={contactId} />
      <textarea name="body" rows={2} maxLength={2000} required placeholder="Escribe una nota (solo la ve el equipo)…" className={inputClass} />
      <FormMessage error={state.error} />
      <SubmitButton pending="Guardando…">Agregar nota</SubmitButton>
    </form>
  );
}
