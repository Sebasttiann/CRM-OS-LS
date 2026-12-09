"use client";

import { useActionState, useState } from "react";
import { Button, Field, FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";
import { Card, SectionTitle } from "@/components/ui";
import { getProvider, keyMismatch, PROVIDERS, type ProviderId } from "@/agent/providers";
import { listModelsAction, saveAgentAction, testConnectionAction } from "./actions";

type Props = {
  values: {
    enabled: boolean;
    name: string;
    tone: string | null;
    instructions: string;
    disclaimers: string[];
    greeting: string | null;
    handoffMessage: string | null;
    model: string;
    maxToolRounds: number;
    debounceSeconds: number;
    dailyBudgetCents: number;
  };
  keyStatus: string;
  canStoreKey: boolean;
  /** Proveedor y URL en uso (deducidos de la URL guardada). */
  provider: ProviderId;
  baseUrl: string;
  prices: { inPerM: number; outPerM: number } | null;
};

export function AgentForm({ values, keyStatus, canStoreKey, provider: initialProvider, baseUrl, prices }: Props) {
  const [state, action] = useActionState(saveAgentAction, {});
  const [test, testAction, testing] = useActionState(testConnectionAction, {});
  const [models, modelsAction, loadingModels] = useActionState(listModelsAction, {});
  const [providerId, setProviderId] = useState<ProviderId>(initialProvider);
  const [typedKey, setTypedKey] = useState("");
  const provider = getProvider(providerId);
  const mismatch = typedKey ? keyMismatch(typedKey, provider) : null;

  return (
    <div className="max-w-2xl space-y-8">
      <form action={action} className="space-y-8">
        <Card className="space-y-2">
          <label className="flex items-center gap-2 font-medium">
            <input key={String(values.enabled)} type="checkbox" name="enabled" defaultChecked={values.enabled} /> Agente activado
          </label>
          <p className="text-sm text-muted">
            Cuando está activo, responde solo a los mensajes nuevos (Simulador y canales conectados).
            Puedes pausarlo en cada conversación desde la Bandeja.
          </p>
        </Card>

        <section className="space-y-4">
          <SectionTitle description="El paquete de nicho trae una versión inicial; ajústala a tu negocio.">Personalidad</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre del agente">
              <TextInput name="name" defaultValue={values.name} required maxLength={60} />
            </Field>
            <Field label="Tono">
              <TextInput name="tone" defaultValue={values.tone ?? ""} maxLength={200} placeholder="cercano, amable y breve" />
            </Field>
          </div>
          <Field label="Instrucciones" hint="Qué hace, qué pregunta y qué no debe hacer.">
            <textarea name="instructions" rows={5} defaultValue={values.instructions} required className={inputClass} />
          </Field>
          <Field label="Límites (uno por línea)" hint="Ej.: No diagnosticas. Ante una urgencia, derivas a una persona.">
            <textarea name="disclaimers" rows={3} defaultValue={values.disclaimers.join("\n")} className={inputClass} />
          </Field>
          <Field label="Saludo inicial">
            <TextInput name="greeting" defaultValue={values.greeting ?? ""} maxLength={500} />
          </Field>
          <Field label="Mensaje al pasar con una persona">
            <TextInput name="handoffMessage" defaultValue={values.handoffMessage ?? ""} required maxLength={500} />
          </Field>
        </section>

        <section className="space-y-4">
          <SectionTitle description="Elige tu proveedor: la URL y los ajustes de cada uno se ponen solos.">Modelo de IA</SectionTitle>
          <Field label="Proveedor">
            <select name="provider" value={providerId} onChange={(e) => setProviderId(e.target.value as ProviderId)} className={inputClass}>
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </Field>
          {provider.id === "other" ? (
            <Field label="URL de la API" hint="Debe ser compatible con OpenAI (termina normalmente en /v1).">
              <TextInput name="llmBaseUrl" type="url" defaultValue={initialProvider === "other" ? baseUrl : ""} placeholder="https://…/v1" required />
            </Field>
          ) : (
            <p className="text-xs text-muted">
              URL: {provider.baseUrl}
              {provider.keysUrl ? (
                <>
                  {" · "}
                  <a href={provider.keysUrl} target="_blank" rel="noreferrer" className="text-brand-ink underline">Crear una clave</a>
                </>
              ) : null}
            </p>
          )}
          <Field label="Clave de la API" hint={`Estado: ${keyStatus}. Déjalo vacío para no cambiarla. No la compartas con nadie.`}>
            <TextInput
              name="apiKey"
              type="password"
              autoComplete="off"
              disabled={!canStoreKey}
              onChange={(e) => setTypedKey(e.target.value)}
              placeholder={canStoreKey ? "Pega aquí la clave nueva" : "Falta ENCRYPTION_KEY: usa la variable LLM_API_KEY"}
            />
          </Field>
          <FormMessage warning={mismatch ?? undefined} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="clearKey" /> Borrar la clave guardada
          </label>
          <Field label="Modelo" hint={`Elígelo de la lista o escríbelo tal como lo nombra el proveedor (ej.: ${provider.modelExample}).`}>
            <TextInput name="model" list="llm-models" defaultValue={values.model} maxLength={120} placeholder={provider.modelExample} />
          </Field>
          <datalist id="llm-models">
            {(models.models ?? []).map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <div className="space-y-2">
            <Button type="submit" formAction={modelsAction} formNoValidate variant="secondary" busy={loadingModels}>
              {loadingModels ? "Buscando modelos…" : "Ver modelos disponibles"}
            </Button>
            <FormMessage
              error={models.error}
              ok={models.models ? `${models.models.length} modelos encontrados: haz clic en el campo Modelo para elegir.` : undefined}
            />
          </div>
          {provider.reportsCost ? (
            <p className="text-xs text-muted">Este proveedor informa el costo de cada respuesta: el tope diario lo usa directamente.</p>
          ) : (
            <div className="space-y-2">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Precio de entrada (USD por millón de tokens)">
                  <TextInput name="priceIn" type="number" min={0} step="any" defaultValue={prices?.inPerM ?? ""} />
                </Field>
                <Field label="Precio de salida (USD por millón de tokens)">
                  <TextInput name="priceOut" type="number" min={0} step="any" defaultValue={prices?.outPerM ?? ""} />
                </Field>
              </div>
              <p className="text-xs text-muted">
                Este proveedor no informa el costo: el tope diario se estima con estos precios. Si cambias de modelo, se buscan solos al guardar.
              </p>
            </div>
          )}
        </section>

        <section className="space-y-4">
          <SectionTitle>Límites técnicos</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Tope diario (USD)" hint="Si se supera, el agente deja de responder hasta mañana.">
              <TextInput name="dailyBudget" type="number" min={0} max={1000} step={0.5} defaultValue={values.dailyBudgetCents / 100} required />
            </Field>
            <Field label="Espera antes de responder (s)" hint="Agrupa mensajes seguidos.">
              <TextInput name="debounceSeconds" type="number" min={0} max={60} defaultValue={values.debounceSeconds} required />
            </Field>
            <Field label="Máx. pasos por respuesta">
              <TextInput name="maxToolRounds" type="number" min={1} max={10} defaultValue={values.maxToolRounds} required />
            </Field>
          </div>
        </section>

        <FormMessage error={state.error} warning={state.warning} ok={state.ok ? "Guardado." : undefined} />
        <SubmitButton>Guardar</SubmitButton>
      </form>

      <form action={testAction} className="space-y-2">
        <Button type="submit" variant="secondary" busy={testing}>{testing ? "Probando…" : "Probar conexión con la IA"}</Button>
        <FormMessage error={test.error} ok={test.warning} />
      </form>
    </div>
  );
}
