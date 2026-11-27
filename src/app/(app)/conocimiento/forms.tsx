"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Field, FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";
import { Card } from "@/components/ui";
import { saveTextAction, uploadDocumentAction, uploadTableAction } from "./actions";

const MAX_BYTES = 4 * 1024 * 1024;

export function UploadForm({ kind }: { kind: "document" | "table" }) {
  const table = kind === "table";
  const [state, action] = useActionState(table ? uploadTableAction : uploadDocumentAction, {});
  const [tooBig, setTooBig] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <Card>
      <form ref={ref} action={action} className="space-y-3">
        <p className="font-medium">{table ? "Importar tabla" : "Subir archivo"}</p>
        <Field label="Archivo" hint={table ? "Excel (.xlsx) o CSV, hasta 4 MB. La primera fila son los títulos." : "PDF, Word (.docx) o TXT, hasta 4 MB. Se guarda solo el texto."}>
          <input
            type="file"
            name="file"
            required
            accept={table ? ".xlsx,.csv" : ".pdf,.docx,.txt,.md"}
            onChange={(e) => setTooBig((e.target.files?.[0]?.size ?? 0) > MAX_BYTES)}
            className={inputClass}
          />
        </Field>
        <Field label="Título (opcional)">
          <TextInput name="title" maxLength={150} placeholder={table ? "Lista de precios" : "Políticas de la clínica"} />
        </Field>
        <FormMessage error={tooBig ? "El archivo supera el máximo de 4 MB." : state.error} ok={state.ok ? "Agregado." : undefined} />
        {tooBig ? null : <SubmitButton pending="Leyendo el archivo…">{table ? "Importar" : "Subir"}</SubmitButton>}
      </form>
    </Card>
  );
}

export function TextForm({ document }: { document?: { id: string; title: string; content: string } }) {
  const [state, action] = useActionState(saveTextAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && !document) ref.current?.reset();
  }, [state, document]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <input type="hidden" name="id" value={document?.id ?? ""} />
      <Field label="Título">
        <TextInput name="title" required maxLength={150} defaultValue={document?.title} placeholder="Ubicación y formas de pago" />
      </Field>
      <Field label="Texto">
        <textarea name="content" required rows={document ? 12 : 6} defaultValue={document?.content} className={inputClass} />
      </Field>
      <FormMessage error={state.error} ok={state.ok ? "Guardado." : undefined} />
      <SubmitButton>{document ? "Guardar cambios" : "Agregar texto"}</SubmitButton>
    </form>
  );
}
