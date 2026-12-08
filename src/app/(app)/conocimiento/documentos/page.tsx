import { connection } from "next/server";
import { asc, ne } from "drizzle-orm";
import { getDb } from "@/db/client";
import { knowledgeDocuments } from "@/db/schema";
import { Card, ListBox, Muted, SectionTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/session";
import { DocumentActions } from "../document-actions";
import { TextForm, UploadForm } from "../forms";

export const metadata = { title: "Documentos · Base de conocimiento · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

export default async function DocumentsPage() {
  await connection();
  await requireAdmin();
  const docs = await getDb()
    .select()
    .from(knowledgeDocuments)
    .where(ne(knowledgeDocuments.kind, "table"))
    .orderBy(asc(knowledgeDocuments.createdAt));

  return (
    <section className="max-w-3xl space-y-4">
      <SectionTitle description="Sube un archivo o escribe el texto. Revisa y corrige lo que se leyó: eso es exactamente lo que verá el agente.">
        Documentos y textos
      </SectionTitle>
      {docs.length ? (
        <ListBox>
          {docs.map((d) => (
            <li key={d.id} className="space-y-2 p-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{d.title}</p>
                  <p className="truncate text-muted">
                    {d.filename ?? "Texto escrito"} · {d.content.length.toLocaleString("es")} caracteres
                  </p>
                </div>
                <DocumentActions id={d.id} active={d.active} />
              </div>
              <details>
                <summary className="cursor-pointer text-brand-ink">Ver y editar el texto</summary>
                <div className="mt-3">
                  <TextForm document={{ id: d.id, title: d.title, content: d.content }} />
                </div>
              </details>
            </li>
          ))}
        </ListBox>
      ) : (
        <Muted>Aún no hay documentos.</Muted>
      )}
      <UploadForm kind="document" />
      <Card className="space-y-3">
        <p className="font-medium">Escribir un texto</p>
        <TextForm />
      </Card>
    </section>
  );
}
