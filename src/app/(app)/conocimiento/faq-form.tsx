"use client";

import { useActionState, useEffect, useRef } from "react";
import { Field, FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";
import { Card } from "@/components/ui";
import { addFaqAction } from "./actions";

export function FaqForm() {
  const [state, action] = useActionState(addFaqAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <Card>
      <form ref={ref} action={action} className="space-y-3">
        <Field label="Pregunta">
          <TextInput name="question" required maxLength={300} placeholder="¿Aceptan tarjeta?" />
        </Field>
        <Field label="Respuesta">
          <textarea name="answer" rows={2} required maxLength={2000} className={inputClass} />
        </Field>
        <FormMessage error={state.error} ok={state.ok ? "Agregada." : undefined} />
        <SubmitButton>Agregar pregunta</SubmitButton>
      </form>
    </Card>
  );
}
