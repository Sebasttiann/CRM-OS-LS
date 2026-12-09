"use client";

import { useActionState, useEffect, useRef } from "react";
import { completeSetupAction } from "./actions";
import { Field, FormMessage, SubmitButton, TextInput, inputClass } from "@/components/form";

type Props = {
  defaults: { businessName: string; timezone: string; niche: string };
  niches: { key: string; label: string }[];
  timezones: string[];
  /** Si la zona horaria aún no se configuró, se propone la del navegador. */
  detectTimezone: boolean;
};

/** Paso 2 de la instalación: datos del negocio y nicho. */
export function WizardForm({ defaults, niches, timezones, detectTimezone }: Props) {
  const [state, action] = useActionState(completeSetupAction, {});
  const tzRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (!detectTimezone || !tzRef.current) return;
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timezones.includes(browserZone)) tzRef.current.value = browserZone;
  }, [detectTimezone, timezones]);

  return (
    <form action={action} className="space-y-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted">Paso 2 de 2</p>
        <h2 className="text-2xl font-semibold tracking-tight">Cuéntanos de tu negocio</h2>
        <p className="mt-1 text-sm text-muted">
          Podrás cambiarlo después en Ajustes. El nicho define los servicios, las etapas y el
          tono del agente.
        </p>
      </div>
      <Field label="Nombre del negocio">
        <TextInput
          name="businessName"
          defaultValue={defaults.businessName}
          required
          minLength={2}
          maxLength={80}
          autoFocus
        />
      </Field>
      <Field
        label="Zona horaria"
        hint="Las citas y los horarios se calculan en esta zona. Si se equivoca, las citas salen a la hora equivocada."
      >
        <select
          ref={tzRef}
          name="timezone"
          defaultValue={defaults.timezone}
          className={inputClass}
          required
        >
          {timezones.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Nicho" hint="¿Tu rubro no está? Elige «Otro negocio de servicios» y después créalo a tu medida con IA en Ajustes → Nicho.">
        <select name="niche" defaultValue={defaults.niche} className={inputClass} required>
          {niches.map((n) => (
            <option key={n.key} value={n.key}>
              {n.label}
            </option>
          ))}
        </select>
      </Field>
      <FormMessage error={state.error} />
      <SubmitButton pending="Aplicando…">Terminar instalación</SubmitButton>
    </form>
  );
}
