"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";
import { simulateAction } from "../bandeja/actions";

export function SimulateForm({ contactId, contactName }: { contactId: string | "new"; contactName?: string }) {
  const [state, action] = useActionState(simulateAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) {
      const body = ref.current?.elements.namedItem("body") as HTMLTextAreaElement | null;
      if (body) body.value = "";
    }
  }, [state]);

  return (
    <form ref={ref} action={action} className="space-y-2">
      <input type="hidden" name="contactId" value={contactId} />
      {contactId === "new" ? <TextInput name="newName" required maxLength={120} placeholder="Nombre del cliente de prueba" /> : null}
      <textarea
        name="body"
        rows={2}
        maxLength={4000}
        required
        placeholder={contactName ? `Escribe como ${contactName}… (Ctrl+Enter)` : "Escribe el primer mensaje… (Ctrl+Enter)"}
        className={inputClass}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) ref.current?.requestSubmit();
        }}
      />
      <FormMessage error={state.error} />
      <SubmitButton pending="Enviando…">Enviar como cliente</SubmitButton>
    </form>
  );
}
