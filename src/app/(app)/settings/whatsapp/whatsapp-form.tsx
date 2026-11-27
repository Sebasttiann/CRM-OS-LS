"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, TextInput } from "@/components/form";
import { SectionTitle } from "@/components/ui";
import { saveWhatsappAction } from "./actions";

type Props = {
  values: { accountId: string; instagramAccountId: string; messengerAccountId: string; displayName: string; templateName: string; templateLanguage: string };
  keyStatus: string;
  hasSecret: boolean;
};

export function WhatsappForm({ values, keyStatus, hasSecret }: Props) {
  const [state, action] = useActionState(saveWhatsappAction, {});
  return (
    <form action={action} className="max-w-2xl space-y-8">
      <section className="space-y-4">
        <SectionTitle description="En zernio.com conecta tu número de WhatsApp Business; luego copia aquí la clave de API y el Account ID de esa cuenta.">
          1 · Credenciales de Zernio
        </SectionTitle>
        <Field label="Clave de API de Zernio" hint={`Estado: ${keyStatus}. Déjalo vacío para no cambiarla.`}>
          <TextInput name="apiKey" type="password" autoComplete="off" placeholder="Pega aquí la clave" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Account ID (WhatsApp)">
            <TextInput name="accountId" defaultValue={values.accountId} required maxLength={200} />
          </Field>
          <Field label="Nombre para mostrar (opcional)">
            <TextInput name="displayName" defaultValue={values.displayName} maxLength={80} placeholder="WhatsApp de la clínica" />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle description="Opcional. Conecta primero la cuenta en zernio.com → Connections y pega aquí su Account ID. Usan la misma clave y el mismo webhook.">
          Instagram y Messenger
        </SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Account ID de Instagram">
            <TextInput name="instagramAccountId" defaultValue={values.instagramAccountId} maxLength={200} />
          </Field>
          <Field label="Account ID de Facebook (Messenger)">
            <TextInput name="messengerAccountId" defaultValue={values.messengerAccountId} maxLength={200} />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle description="Zernio firma cada aviso con este secreto. Si lo dejas vacío, se genera uno automáticamente.">
          2 · Secreto del webhook
        </SectionTitle>
        <Field label="Secreto" hint={hasSecret ? "Ya hay uno guardado (lo ves abajo). Escribe otro solo si quieres cambiarlo." : "Se generará al guardar."}>
          <TextInput name="webhookSecret" type="password" autoComplete="off" maxLength={200} />
        </Field>
      </section>

      <section className="space-y-4">
        <SectionTitle description="Pasadas 24 h desde el último mensaje del cliente, WhatsApp solo permite plantillas aprobadas por Meta. Crea en Zernio una plantilla con dos variables: {{1}} nombre y {{2}} cita (servicio, día y hora).">
          3 · Plantilla de recordatorio (opcional)
        </SectionTitle>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Nombre de la plantilla">
            <TextInput name="templateName" defaultValue={values.templateName} maxLength={120} placeholder="recordatorio_cita" />
          </Field>
          <Field label="Idioma">
            <TextInput name="templateLanguage" defaultValue={values.templateLanguage || "es"} maxLength={10} />
          </Field>
        </div>
      </section>

      <FormMessage error={state.error} ok={state.ok ? "Conectado y verificado con Zernio." : undefined} />
      <SubmitButton pending="Verificando con Zernio…">Guardar y verificar</SubmitButton>
    </form>
  );
}
