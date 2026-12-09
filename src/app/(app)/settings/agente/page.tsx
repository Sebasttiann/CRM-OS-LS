import Link from "next/link";
import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { agentRuns, contacts, conversations } from "@/db/schema";
import { Badge, ListBox, Muted, SectionTitle, type Tone } from "@/components/ui";
import { providerFromUrl } from "@/agent/providers";
import { effectiveBaseUrl, getAgentSettings, modelPrices, resolveLlmCredentials, spentTodayCents } from "@/agent/settings";
import { canEncrypt, maskSecret } from "@/lib/crypto";
import { formatDateTime } from "@/lib/format";
import { getNicheContext } from "@/lib/niche-context";
import { requireAdmin } from "@/lib/session";
import { AgentForm } from "./agent-form";

export const metadata = { title: "Agente · Ajustes" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

const OUTCOME: Record<string, { label: string; tone: Tone }> = {
  replied: { label: "Respondió", tone: "green" },
  handoff: { label: "Derivó", tone: "amber" },
  skipped: { label: "Omitido", tone: "neutral" },
  error: { label: "Error", tone: "red" },
};

export default async function AgentSettingsPage() {
  await connection();
  await requireAdmin();
  const db = getDb();
  const { business } = await getNicheContext(db);
  const settings = await getAgentSettings(db);
  if (!settings) return <Muted>Falta la configuración del agente: aplica un nicho en la instalación.</Muted>;

  const creds = resolveLlmCredentials(settings);
  const keyStatus = creds
    ? `configurada (${creds.source === "base" ? "guardada cifrada" : "variable LLM_API_KEY"}: ${maskSecret(creds.apiKey)})`
    : "sin configurar";

  const [runs, spent] = await Promise.all([
    db
      .select({
        id: agentRuns.id,
        createdAt: agentRuns.createdAt,
        outcome: agentRuns.outcome,
        error: agentRuns.error,
        toolCalls: agentRuns.toolCalls,
        tokensIn: agentRuns.tokensIn,
        tokensOut: agentRuns.tokensOut,
        costCents: agentRuns.costCents,
        conversationId: agentRuns.conversationId,
        contactName: contacts.fullName,
      })
      .from(agentRuns)
      .leftJoin(conversations, eq(conversations.id, agentRuns.conversationId))
      .leftJoin(contacts, eq(contacts.id, conversations.contactId))
      .orderBy(desc(agentRuns.createdAt))
      .limit(15),
    spentTodayCents(db, business.timezone),
  ]);

  return (
    <div className="space-y-12">
      <AgentForm
        values={settings}
        keyStatus={keyStatus}
        canStoreKey={canEncrypt()}
        provider={providerFromUrl(effectiveBaseUrl(settings)).id}
        baseUrl={effectiveBaseUrl(settings)}
        prices={modelPrices(settings)}
      />

      <p className="max-w-2xl text-sm text-muted">
        Las preguntas frecuentes, documentos, servicios y horarios que usa el agente están en{" "}
        <Link href="/conocimiento" className="text-brand-ink underline">Base de conocimiento</Link>.
      </p>

      <section className="space-y-4">
        <SectionTitle description={`Gasto de hoy: ${(spent / 100).toFixed(2)} USD de ${(settings.dailyBudgetCents / 100).toFixed(2)} USD (${providerFromUrl(effectiveBaseUrl(settings)).reportsCost ? "según lo que informa el proveedor" : "estimado con el precio por millón de tokens"}).`}>
          Últimas respuestas del agente
        </SectionTitle>
        {runs.length === 0 ? (
          <Muted>Todavía no respondió nada. Pruébalo en el Simulador.</Muted>
        ) : (
          <ListBox>
            {runs.map((r) => {
              const tools = (r.toolCalls as { tool: string }[]).map((t) => t.tool);
              const o = OUTCOME[r.outcome ?? "error"];
              return (
                <li key={r.id} className="space-y-1 p-3 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    <Badge tone={o.tone}>{o.label}</Badge>
                    {r.conversationId ? (
                      <Link href={`/bandeja/${r.conversationId}`} className="font-medium hover:underline">{r.contactName ?? "Conversación"}</Link>
                    ) : null}
                    <span className="text-muted">{formatDateTime(r.createdAt, business.timezone)}</span>
                    <span className="text-muted">· {r.tokensIn + r.tokensOut} tokens · {(Number(r.costCents) / 100).toFixed(4)} USD</span>
                  </p>
                  {tools.length ? <p className="text-muted">Herramientas: {tools.join(" → ")}</p> : null}
                  {r.error ? <p className={r.outcome === "skipped" ? "text-amber-700 dark:text-amber-400" : "text-red-600 dark:text-red-400"}>{r.error}</p> : null}
                </li>
              );
            })}
          </ListBox>
        )}
      </section>
    </div>
  );
}
