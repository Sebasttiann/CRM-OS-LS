import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { knowledgeEntries } from "@/db/schema";
import { ListBox, Muted, SectionTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/session";
import { deleteFaqAction } from "./actions";
import { FaqForm } from "./faq-form";

export const metadata = { title: "Base de conocimiento · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

export default async function FaqPage() {
  await connection();
  await requireAdmin();
  const faq = await getDb().select().from(knowledgeEntries).orderBy(asc(knowledgeEntries.createdAt));

  return (
    <section className="max-w-2xl space-y-4">
      <SectionTitle description="Escribe la pregunta y la respuesta tal como quieres que se conteste. Si no encuentra una respuesta, el agente no inventa: ofrece que responda una persona.">
        Preguntas frecuentes
      </SectionTitle>
      {faq.length ? (
        <ListBox>
          {faq.map((f) => (
            <li key={f.id} className="flex items-start gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{f.question}</p>
                <p className="whitespace-pre-wrap text-muted">{f.answer}</p>
              </div>
              <form action={deleteFaqAction}>
                <input type="hidden" name="id" value={f.id} />
                <button type="submit" className="text-red-600 hover:underline">Quitar</button>
              </form>
            </li>
          ))}
        </ListBox>
      ) : (
        <Muted>Aún no hay preguntas frecuentes.</Muted>
      )}
      <FaqForm />
    </section>
  );
}
