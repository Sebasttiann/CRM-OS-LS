import { connection } from "next/server";
import { getDb } from "@/db/client";
import { ButtonLink, Card } from "@/components/ui";
import { getAgentSettings, resolveLlmCredentials } from "@/agent/settings";
import { getActiveNichePack } from "@/niche/apply";
import { buildExternalAiPrompt } from "@/niche/generate";
import { listBundledNiches } from "@/niche/packs";
import { requireAdmin } from "@/lib/session";
import { NicheStudio } from "./niche-studio";

export const metadata = { title: "Nicho · Ajustes · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

export default async function NichePage() {
  await connection();
  await requireAdmin();
  const db = getDb();
  const [pack, settings] = await Promise.all([getActiveNichePack(db), getAgentSettings(db)]);
  const aiReady = Boolean(resolveLlmCredentials(settings) && settings?.model);

  return (
    <div className="space-y-8">
      <Card className="flex max-w-2xl flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Nicho actual</p>
          <p className="text-lg font-semibold">{pack?.label ?? "Sin nicho"}</p>
          {pack ? (
            <p className="text-sm text-muted">
              {pack.terminology.contacts} · {pack.terminology.appointment} · {pack.services.length} servicio(s) · agente {pack.agent.name}
            </p>
          ) : null}
        </div>
        {pack ? (
          <ButtonLink variant="secondary" href="/api/niche/export" prefetch={false}>Descargar JSON</ButtonLink>
        ) : null}
      </Card>
      <NicheStudio niches={listBundledNiches()} activeKey={pack?.key ?? null} aiReady={aiReady} externalPrompt={buildExternalAiPrompt()} />
    </div>
  );
}
