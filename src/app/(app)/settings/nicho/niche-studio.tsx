"use client";

import { useActionState, useState } from "react";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/form";
import { Card, SectionTitle } from "@/components/ui";
import { applyNicheAction, prepareNicheAction, type NicheState } from "./actions";
import { CopyPromptButton } from "./copy-prompt-button";

type Props = { niches: { key: string; label: string }[]; activeKey: string | null; aiReady: boolean; externalPrompt: string };

export function NicheStudio({ niches, activeKey, aiReady, externalPrompt }: Props) {
  const [state, prepare] = useActionState(prepareNicheAction, {} as NicheState);
  const [applied, apply] = useActionState(applyNicheAction, {} as NicheState);
  const [replace, setReplace] = useState(true);
  const replaceBox = (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="replace" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="mt-1" />
      <span>
        Cambio limpio: desactivar servicios y quitar etapas que no sean de este nicho (sus contactos pasan a la primera etapa).
        Nunca se borran citas, contactos ni conversaciones.
      </span>
    </label>
  );

  return (
    <div className="max-w-2xl space-y-10">
      <section className="space-y-4">
        <SectionTitle description="Paquetes listos para usar.">Elegir un nicho incluido</SectionTitle>
        <form action={prepare} className="space-y-3">
          <input type="hidden" name="mode" value="bundled" />
          <select name="source" defaultValue={`bundled:${activeKey ?? niches[0]?.key}`} className={inputClass}>
            {niches.map((n) => (
              <option key={n.key} value={`bundled:${n.key}`}>
                {n.label}{n.key === activeKey ? " (actual)" : ""}
              </option>
            ))}
          </select>
          {replaceBox}
          <SubmitButton pending="Calculando…">Ver qué cambia</SubmitButton>
        </form>
      </section>

      <section className="space-y-4">
        <SectionTitle description="Describe tu negocio y la IA arma servicios, etapas, campos, preguntas frecuentes y la personalidad del agente. Usa la clave y el modelo de Ajustes → Agente IA: cuesta unos centavos, una sola vez.">
          Crear un nicho con IA
        </SectionTitle>
        <form action={prepare} className="space-y-3">
          <input type="hidden" name="mode" value="ai" />
          <Field label="¿Cómo es tu negocio?" hint="Ej.: Centro de estética facial en Lima, 2 cosmetólogas; hacemos limpiezas faciales, peelings y depilación láser. Atendemos de lunes a sábado.">
            <textarea name="description" rows={4} maxLength={2000} required disabled={!aiReady} className={inputClass} />
          </Field>
          {replaceBox}
          {aiReady ? (
            <SubmitButton pending="La IA está armando el nicho (puede tardar ~30 s)…">Generar con IA</SubmitButton>
          ) : (
            <p className="text-sm text-muted">Configura primero la clave y el modelo en Ajustes → Agente IA.</p>
          )}
        </form>
      </section>

      <section className="space-y-3">
        <SectionTitle description="¿Prefieres usar tu propio plan de ChatGPT, Claude u otra IA, sin gastar la clave del CRM? Copia estas instrucciones, pégalas en tu IA con la descripción de tu negocio y pega el JSON que te devuelva en «Avanzado» (aquí abajo).">
          Crear el nicho con tu propia IA (gratis con tu plan)
        </SectionTitle>
        <CopyPromptButton text={externalPrompt} />
      </section>

      <details>
        <summary className="cursor-pointer text-sm font-medium">Avanzado: pegar o editar un paquete en JSON</summary>
        <form action={prepare} className="mt-3 space-y-3">
          <input type="hidden" name="mode" value="json" />
          <textarea name="packJson" rows={10} className={`${inputClass} font-mono text-xs`} placeholder='{ "key": "...", "label": "...", … }' />
          {replaceBox}
          <SubmitButton pending="Validando…">Validar y ver qué cambia</SubmitButton>
        </form>
      </details>

      <FormMessage error={state.error} />

      {state.preview && state.packJson ? (
        <Card className="space-y-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Vista previa</p>
            <h3 className="text-lg font-semibold">{state.preview.label}</h3>
            <p className="text-sm text-muted">
              Vocabulario: {state.preview.terminology} · Agente: {state.preview.agentName} · {state.preview.services} servicio(s)
            </p>
          </div>
          <ul className="space-y-1 text-sm">
            <li>Servicios nuevos: {state.preview.servicesToCreate.join(", ") || "ninguno"}</li>
            {state.replace ? <li>Servicios que se desactivan: {state.preview.servicesToDeactivate.join(", ") || "ninguno"}</li> : null}
            <li>Etapas nuevas: {state.preview.stagesToCreate.join(", ") || "ninguna"}</li>
            {state.replace ? (
              <li>
                Etapas que se quitan:{" "}
                {state.preview.stagesToRemove.length
                  ? state.preview.stagesToRemove.map((s) => `${s.name} (${s.contacts} contacto(s) se mueven)`).join(", ")
                  : "ninguna"}
              </li>
            ) : null}
            <li>La personalidad del agente se reemplaza por la del nicho. Las preguntas frecuentes nuevas se agregan a las tuyas.</li>
          </ul>
          <form action={apply} className="space-y-3">
            <details>
              <summary className="cursor-pointer text-sm opacity-80">Ver o retocar el JSON antes de aplicar</summary>
              <textarea name="packJson" defaultValue={state.packJson} key={state.packJson} rows={14} className={`${inputClass} mt-2 font-mono text-xs`} />
            </details>
            {state.replace ? <input type="hidden" name="replace" value="on" /> : null}
            <FormMessage error={applied.error} ok={applied.applied} />
            <SubmitButton pending="Aplicando…">Aplicar este nicho</SubmitButton>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
