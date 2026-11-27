"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { createLlmClient, LlmError } from "@/agent/llm";
import { getAgentSettings, resolveLlmCredentials } from "@/agent/settings";
import { applyNichePack, previewNichePack, type NichePreview } from "@/niche/apply";
import { generateNichePack, NicheGenerationError } from "@/niche/generate";
import { bundledNiches, type BundledNicheKey } from "@/niche/packs";
import { requireAdmin } from "@/lib/session";

export type NicheState = {
  error?: string;
  preview?: Omit<NichePreview, "pack"> & { label: string; key: string; agentName: string; services: number; terminology: string };
  packJson?: string;
  replace?: boolean;
  applied?: string;
};

function summarize(p: NichePreview, replace: boolean): NicheState {
  const t = p.pack.terminology;
  return {
    packJson: JSON.stringify(p.pack, null, 2),
    replace,
    preview: {
      key: p.pack.key,
      label: p.pack.label,
      agentName: p.pack.agent.name,
      services: p.pack.services.length,
      terminology: `${t.contacts} · ${t.appointment} · ${t.professional} · ${t.service}`,
      servicesToCreate: p.servicesToCreate,
      servicesToDeactivate: p.servicesToDeactivate,
      stagesToCreate: p.stagesToCreate,
      stagesToRemove: p.stagesToRemove,
    },
  };
}

function zodMessage(err: unknown): string {
  if (err && typeof err === "object" && "issues" in err) {
    const issues = (err as { issues: { path: (string | number)[]; message: string }[] }).issues;
    return `El paquete no es válido: ${issues.slice(0, 5).map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`).join("; ")}`;
  }
  return err instanceof Error ? err.message : "El paquete no es válido.";
}

/** Vista previa de un paquete incluido o de un JSON pegado. */
export async function previewNicheAction(_prev: NicheState, formData: FormData): Promise<NicheState> {
  await requireAdmin();
  const replace = formData.get("replace") === "on";
  const source = String(formData.get("source") ?? "");
  let input: unknown;
  if (source.startsWith("bundled:")) {
    const key = source.slice(8) as BundledNicheKey;
    if (!(key in bundledNiches)) return { error: "Elige un nicho." };
    input = bundledNiches[key];
  } else {
    try {
      input = JSON.parse(String(formData.get("packJson") ?? ""));
    } catch {
      return { error: "El texto no es un JSON válido." };
    }
  }
  try {
    return summarize(await previewNichePack(getDb(), input, { replace }), replace);
  } catch (err) {
    return { error: zodMessage(err) };
  }
}

export async function generateNicheAction(_prev: NicheState, formData: FormData): Promise<NicheState> {
  await requireAdmin();
  const db = getDb();
  const settings = await getAgentSettings(db);
  const creds = resolveLlmCredentials(settings);
  if (!creds || !settings?.model) return { error: "Primero configura la clave y el modelo de IA en Ajustes → Agente IA." };
  const replace = formData.get("replace") === "on";
  try {
    const { pack } = await generateNichePack(createLlmClient(creds), {
      model: settings.model,
      description: String(formData.get("description") ?? "").slice(0, 2000),
    });
    return summarize(await previewNichePack(db, pack, { replace }), replace);
  } catch (err) {
    if (err instanceof NicheGenerationError || err instanceof LlmError) return { error: err.message };
    throw err;
  }
}

export async function applyNicheAction(_prev: NicheState, formData: FormData): Promise<NicheState> {
  await requireAdmin();
  let input: unknown;
  try {
    input = JSON.parse(String(formData.get("packJson") ?? ""));
  } catch {
    return { error: "El JSON no es válido." };
  }
  try {
    const r = await applyNichePack(getDb(), input, { replace: formData.get("replace") === "on" });
    revalidatePath("/", "layout");
    return {
      applied: `Nicho "${r.pack.label}" aplicado: ${r.servicesCreated} servicio(s) nuevo(s), ${r.servicesDeactivated} desactivado(s), ${r.stagesRemoved} etapa(s) quitada(s), ${r.faqCreated} pregunta(s) frecuente(s) nueva(s).`,
    };
  } catch (err) {
    return { error: zodMessage(err) };
  }
}

/** Un solo punto de entrada para la pantalla: paquete incluido, JSON pegado o generado con IA. */
export async function prepareNicheAction(prev: NicheState, formData: FormData): Promise<NicheState> {
  return formData.get("mode") === "ai" ? generateNicheAction(prev, formData) : previewNicheAction(prev, formData);
}
