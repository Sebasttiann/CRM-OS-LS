"use client";

import { useEffect, useState, useTransition } from "react";
import { FormMessage, TextInput } from "@/components/form";
import { fillTemplate, type TemplateInfo } from "@/channels/templates";
import { listTemplatesAction, sendTemplateAction } from "./actions";

const keyOf = (t: TemplateInfo) => `${t.name}·${t.language}`;
const FAILED = "No se pudo conectar. Inténtalo de nuevo.";

export function TemplatePicker({ conversationId, contactName, onClose }: { conversationId: string; contactName: string | null; onClose: () => void }) {
  const [list, setList] = useState<TemplateInfo[]>();
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    listTemplatesAction(conversationId)
      .then((r) => {
        if (!alive) return;
        setList(r.templates ?? []);
        setError(r.error);
      })
      .catch(() => {
        if (!alive) return;
        setList([]);
        setError(FAILED);
      });
    return () => {
      alive = false;
    };
  }, [conversationId]);

  const template = list?.find((t) => keyOf(t) === selected);

  function choose(key: string) {
    const next = list?.find((t) => keyOf(t) === key);
    setSelected(key);
    setError(undefined);
    // La primera variable suele ser el nombre: se propone el del contacto y se puede cambiar.
    const first = next?.variables[0];
    const name = contactName?.split(" ")[0];
    setValues(first && name && (first === "1" || first === "nombre") ? { [first]: name } : {});
  }

  function send() {
    if (!template) return;
    startTransition(async () => {
      try {
        const result = await sendTemplateAction({ conversationId, name: template.name, language: template.language, values });
        if (result.ok) onClose();
        else setError(result.error);
      } catch {
        setError(FAILED);
      }
    });
  }

  return (
    <div className="animate-pop max-h-52 sm:max-h-80 space-y-2 overflow-y-auto rounded-xl border border-line bg-surface p-3">
      {!list ? <p className="text-sm text-muted">Cargando plantillas…</p> : null}
      {list && !list.length && !error ? (
        <p className="text-sm text-muted">No tienes plantillas aprobadas. Créalas en Zernio → WhatsApp → Templates y espera la aprobación de Meta.</p>
      ) : null}
      {list?.length ? (
        <select
          value={selected}
          onChange={(e) => choose(e.target.value)}
          aria-label="Plantilla"
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm"
        >
          <option value="">Elige una plantilla…</option>
          {list.map((t) => (
            <option key={keyOf(t)} value={keyOf(t)}>
              {t.name} ({t.language}){t.unsupported ? " · no disponible aquí" : ""}
            </option>
          ))}
        </select>
      ) : null}

      {template?.unsupported ? <p className="text-sm text-muted">{template.unsupported} Envíala desde Zernio.</p> : null}

      {template && !template.unsupported ? (
        <>
          {template.variables.map((v) => (
            <TextInput
              key={v}
              aria-label={`Variable ${v}`}
              placeholder={`Valor de {{${v}}}`}
              maxLength={500}
              value={values[v] ?? ""}
              onChange={(e) => setValues((current) => ({ ...current, [v]: e.target.value }))}
            />
          ))}
          <p className="whitespace-pre-wrap rounded-lg bg-surface-2 p-2.5 text-sm">
            {[template.header, fillTemplate(template.body, values), template.footer].filter(Boolean).join("\n")}
          </p>
          <button
            type="button"
            onClick={send}
            disabled={pending || template.variables.some((v) => !values[v]?.trim())}
            className="press rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-fg shadow-soft disabled:opacity-60"
          >
            {pending ? "Enviando…" : "Enviar plantilla"}
          </button>
        </>
      ) : null}

      <FormMessage error={error} />
    </div>
  );
}
