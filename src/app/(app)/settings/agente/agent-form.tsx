"use client";

import { useActionState } from "react";
import { Button, Field, FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";
import { Card, SectionTitle } from "@/components/ui";
import { saveAgentAction, testConnectionAction } from "./actions";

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
    llmBaseUrl: string | null;
    maxToolRounds: number;
    debounceSeconds: number;
    dailyBudgetCents: number;
  };
  keyStatus: string;
  canStoreKey: boolean;
  defaultBaseUrl: string;
};

export function AgentForm({ values, keyStatus, canStoreKey, defaultBaseUrl }: Props) {
  const [state, action] = useActionState(saveAgentAction, {});
  const [test, testAction, testing] = useActionState(testConnectionAction, {});

  return (
    <div className="max-w-2xl space-y-8">
      <form action={action} className="space-y-8">
        <Card className="space-y-2">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" name="enabled" defaultChecked={values.enabled} /> Agente activado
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
          <SectionTitle description="Cualquier API compatible con OpenAI. Por defecto, OpenRouter (una sola clave para muchos modelos).">
            Modelo de IA
          </SectionTitle>
          <Field label="Modelo" hint="Copia el nombre exacto desde la página de modelos de tu proveedor (en OpenRouter: openrouter.ai/models).">
            <TextInput name="model" defaultValue={values.model} maxLength={120} placeholder="proveedor/nombre-del-modelo" />
          </Field>
          <Field label="Clave de la API" hint={`Estado: ${keyStatus}. Déjalo vacío para no cambiarla. No la compartas con nadie.`}>
            <TextInput name="apiKey" type="password" autoComplete="off" disabled={!canStoreKey} placeholder={canStoreKey ? "Pega aquí la clave nueva" : "Falta ENCRYPTION_KEY: usa la variable LLM_API_KEY"} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="clearKey" /> Borrar la clave guardada
          </label>
          <Field label="URL de la API (opcional)">
            <TextInput name="llmBaseUrl" type="url" defaultValue={values.llmBaseUrl ?? ""} placeholder={defaultBaseUrl} />
          </Field>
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

        <FormMessage error={state.error} ok={state.ok ? "Guardado." : undefined} />
        <SubmitButton>Guardar</SubmitButton>
      </form>

      <form action={testAction} className="space-y-2">
        <Button type="submit" variant="secondary" busy={testing}>{testing ? "Probando…" : "Probar conexión con la IA"}</Button>
        <FormMessage error={test.error} ok={test.warning} />
      </form>
    </div>
  );
}
