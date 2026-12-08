import Link from "next/link";
import { connection } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { conversations } from "@/db/schema";
import { AutoRefresh } from "@/components/auto-refresh";
import { ChatThread } from "@/components/chat";
import { getThread, simulatorContacts } from "@/crm/inbox";
import { simulatorConversationId } from "@/crm/messaging";
import { getNicheContext } from "@/lib/niche-context";
import { requireStaff } from "@/lib/session";
import { Notice, PageHeader } from "@/components/ui";
import { agentBlockedReason, getAgentSettings } from "@/agent/settings";
import { ContactPicker } from "./contact-picker";
import { SimulateForm } from "./simulate-form";

export const metadata = { title: "Simulador · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

export default async function SimulatorPage({ searchParams }: PageProps<"/simulador">) {
  await connection();
  await requireStaff();
  const db = getDb();
  const { business, words } = await getNicheContext(db);
  const params = await searchParams;
  const people = await simulatorContacts(db);
  const agentBlocked = agentBlockedReason(await getAgentSettings(db));
  const selected = people.find((p) => p.id === params.contacto);

  const [conversation] = selected
    ? await db
        .select()
        .from(conversations)
        .where(and(eq(conversations.provider, "simulator"), eq(conversations.externalId, simulatorConversationId(selected.id))))
    : [];
  const items = conversation ? await getThread(db, conversation.id) : [];

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <AutoRefresh />
      <PageHeader
        title="Simulador"
        description={<>
          Prueba la conversación sin WhatsApp: aquí escribes <strong>como si fueras el {words.contact.toLowerCase()}</strong>.
          El mensaje entra por la misma puerta que WhatsApp y aparece en la <Link href="/bandeja" className="underline">Bandeja</Link>.
          Responde el agente IA (si está activado) o el equipo desde la Bandeja.
        </>}
      />
      {agentBlocked ? (
        <Notice tone="amber">
          {agentBlocked} <Link href="/settings/agente" className="underline">Configúralo en Ajustes → Agente IA</Link>.
        </Notice>
      ) : null}

      <ContactPicker
        selectedId={selected?.id ?? "new"}
        people={people.map((p) => ({ id: p.id, label: [p.fullName ?? "Sin nombre", p.phone].filter(Boolean).join(" · ") }))}
      />

      <div className="rounded-[2.25rem] border-[6px] border-sidebar bg-surface p-3 shadow-lift">
        <p className="mb-2 border-b border-line pb-2 text-center text-sm font-medium">{business.name}</p>
        <div className="max-h-[50vh] min-h-48 overflow-y-auto px-1">
          <ChatThread items={items} timezone={business.timezone} perspective="contact" />
        </div>
      </div>

      <SimulateForm contactId={selected?.id ?? "new"} contactName={selected?.fullName ?? undefined} />
      {conversation ? (
        <p className="text-center text-sm">
          <Link href={`/bandeja/${conversation.id}`} className="underline">Responder como equipo en la Bandeja →</Link>
        </p>
      ) : null}
    </div>
  );
}
