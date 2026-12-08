import { connection } from "next/server";
import { asc, desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { contacts, pipelineStages } from "@/db/schema";
import { PageHeader } from "@/components/ui";
import { getNicheContext } from "@/lib/niche-context";
import { requireStaff } from "@/lib/session";
import { PipelineBoard } from "./pipeline-board";

export const metadata = { title: "Pipeline · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

export default async function PipelinePage() {
  await connection();
  await requireStaff();
  const db = getDb();
  const { words } = await getNicheContext(db);
  const [stages, rows] = await Promise.all([
    db.select().from(pipelineStages).orderBy(asc(pipelineStages.position)),
    db
      .select({ id: contacts.id, fullName: contacts.fullName, phone: contacts.phone, stageId: contacts.stageId, needsHuman: contacts.needsHuman })
      .from(contacts)
      .orderBy(desc(contacts.updatedAt))
      .limit(2000),
  ]);
  const withoutStage = rows.filter((r) => !r.stageId).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pipeline"
        description={`En qué punto está cada ${words.contact.toLowerCase()}. Arrastra una tarjeta a otra columna, o usa el selector de la tarjeta. ${withoutStage ? `${withoutStage} sin etapa (asígnala desde su ficha).` : ""}`}
      />
      <PipelineBoard
        stages={stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind }))}
        contacts={rows}
        contactWord={words.contact}
      />
    </div>
  );
}
