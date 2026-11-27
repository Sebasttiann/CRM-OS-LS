/** Cómo lee el agente los documentos y tablas de la base de conocimiento. */
import { asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { knowledgeDocuments } from "@/db/schema";

/** Hasta este tamaño total van completos en las instrucciones; por encima, el agente busca. */
export const INLINE_CHARS = 8000;
const CHUNK_CHARS = 1200;
const MAX_RESULTS = 4;

export async function activeDocuments(db: Db) {
  return db
    .select({ title: knowledgeDocuments.title, content: knowledgeDocuments.content })
    .from(knowledgeDocuments)
    .where(eq(knowledgeDocuments.active, true))
    .orderBy(asc(knowledgeDocuments.createdAt));
}

/** Parte un texto en trozos por líneas (una fila de tabla nunca queda cortada). */
export function chunkText(text: string): string[] {
  const chunks: string[] = [];
  let current = "";
  const lines = text.split("\n").flatMap((line) => (line.length <= CHUNK_CHARS ? [line] : (line.match(new RegExp(`.{1,${CHUNK_CHARS}}`, "g")) ?? [])));
  for (const line of lines) {
    if (current && current.length + line.length + 1 > CHUNK_CHARS) {
      chunks.push(current);
      current = "";
    }
    current = current ? `${current}\n${line}` : line;
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

const STOPWORDS = new Set("que los las del por con para una uno como cual cuanto cuanta tiene tienen hay son sus este esta ese esa donde cuando".split(" "));

/** Palabras de la consulta, sin tildes ni plurales. */
function terms(query: string): string[] {
  const words = plain(query)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(es|s)$/, "") : w));
  return [...new Set(words)].slice(0, 8);
}

/** Los trozos que más palabras de la consulta contienen. */
export async function searchDocuments(db: Db, query: string) {
  const wanted = terms(query);
  if (!wanted.length) return [];
  const scored = (await activeDocuments(db)).flatMap((doc) => {
    const title = plain(doc.title);
    return chunkText(doc.content).map((chunk) => {
      const text = plain(chunk);
      const found = wanted.filter((w) => text.includes(w)).length;
      return { title: doc.title, text: chunk, score: found ? found * 2 + wanted.filter((w) => title.includes(w)).length : 0 };
    });
  });
  return scored
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RESULTS)
    .map(({ title, text }) => ({ documento: title, texto: text }));
}
