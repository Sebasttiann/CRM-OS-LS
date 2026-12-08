import { connection } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { knowledgeDocuments } from "@/db/schema";
import { ListBox, Muted, SectionTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/session";
import { DocumentActions } from "../document-actions";
import { UploadForm } from "../forms";

export const metadata = { title: "Tablas · Base de conocimiento · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

const PREVIEW_ROWS = 50;

export default async function TablesPage() {
  await connection();
  await requireAdmin();
  const tables = await getDb()
    .select()
    .from(knowledgeDocuments)
    .where(eq(knowledgeDocuments.kind, "table"))
    .orderBy(asc(knowledgeDocuments.createdAt));

  return (
    <section className="max-w-4xl space-y-4">
      <SectionTitle description="Precios, productos o cualquier lista que tengas en Excel. Para actualizar una tabla, quítala e impórtala de nuevo.">
        Tablas
      </SectionTitle>
      {tables.length ? (
        <ListBox>
          {tables.map((t) => {
            const [header = [], ...body] = t.rows ?? [];
            return (
              <li key={t.id} className="space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.title}</p>
                    <p className="truncate text-muted">
                      {t.filename} · {body.length} filas
                    </p>
                  </div>
                  <DocumentActions id={t.id} active={t.active} />
                </div>
                <details>
                  <summary className="cursor-pointer text-brand-ink">Ver tabla</summary>
                  <div className="mt-2 max-h-96 overflow-auto rounded-lg border border-line">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-surface-2">
                        <tr>
                          {header.map((h, i) => (
                            <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {body.slice(0, PREVIEW_ROWS).map((row, i) => (
                          <tr key={i} className="border-t border-line">
                            {row.map((cell, j) => (
                              <td key={j} className="px-3 py-1.5 align-top">{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {body.length > PREVIEW_ROWS ? <p className="mt-1 text-muted">Se muestran {PREVIEW_ROWS} de {body.length} filas; el agente las consulta todas.</p> : null}
                </details>
              </li>
            );
          })}
        </ListBox>
      ) : (
        <Muted>Aún no hay tablas.</Muted>
      )}
      <UploadForm kind="table" />
    </section>
  );
}
