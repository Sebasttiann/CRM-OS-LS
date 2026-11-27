"use server";

import { revalidatePath } from "next/cache";
import { eq, not } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { knowledgeDocuments, knowledgeEntries } from "@/db/schema";
import { cleanText, ExtractError, extensionOf, extractDocument, extractTables, MAX_CONTENT_CHARS, tableToText } from "@/knowledge/extract";
import type { FormState } from "@/lib/form-state";
import { requireAdmin } from "@/lib/session";

const refresh = () => revalidatePath("/conocimiento", "layout");
const idSchema = z.uuid();

const faqSchema = z.object({
  question: z.string().trim().min(3, "Escribe la pregunta.").max(300),
  answer: z.string().trim().min(1, "Escribe la respuesta.").max(2000),
  category: z.string().trim().max(60).optional(),
});

export async function addFaqAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = faqSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  await getDb().insert(knowledgeEntries).values({ ...parsed.data, category: parsed.data.category || null });
  refresh();
  return { ok: true };
}

export async function deleteFaqAction(formData: FormData) {
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  await getDb().delete(knowledgeEntries).where(eq(knowledgeEntries.id, id.data));
  refresh();
}

const textSchema = z.object({
  id: z.union([z.literal(""), idSchema]).optional(),
  title: z.string().trim().min(2, "Ponle un título.").max(150),
  content: z.string().max(MAX_CONTENT_CHARS, "El texto es demasiado largo."),
});

/** Crea un texto escrito a mano o corrige el de un documento ya subido. */
export async function saveTextAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = textSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const content = cleanText(parsed.data.content);
  if (!content) return { error: "Escribe la información." };
  const { id, title } = parsed.data;
  if (id) await getDb().update(knowledgeDocuments).set({ title, content }).where(eq(knowledgeDocuments.id, id));
  else await getDb().insert(knowledgeDocuments).values({ kind: "text", title, content });
  refresh();
  return { ok: true };
}

async function readUpload(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) throw new ExtractError("Elige un archivo.");
  const name = file.name.slice(0, 200);
  const typed = String(formData.get("title") ?? "").trim().slice(0, 150);
  return { name, title: typed || name.slice(0, name.length - extensionOf(name).length) || name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

export async function uploadDocumentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  try {
    const { name, title, bytes } = await readUpload(formData);
    const content = await extractDocument(name, bytes);
    await getDb().insert(knowledgeDocuments).values({ kind: "file", title, content, filename: name });
  } catch (err) {
    if (err instanceof ExtractError) return { error: err.message };
    throw err;
  }
  refresh();
  return { ok: true };
}

export async function uploadTableAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  try {
    const { name, title, bytes } = await readUpload(formData);
    const tables = (await extractTables(name, bytes)).map((t) => ({
      kind: "table" as const,
      title: t.sheet ? `${title} · ${t.sheet}` : title,
      content: tableToText(t.rows),
      rows: t.rows,
      filename: name,
    }));
    await getDb().insert(knowledgeDocuments).values(tables);
  } catch (err) {
    if (err instanceof ExtractError) return { error: err.message };
    throw err;
  }
  refresh();
  return { ok: true };
}

/** El agente solo lee lo que está activo. */
export async function toggleDocumentAction(formData: FormData) {
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  await getDb().update(knowledgeDocuments).set({ active: not(knowledgeDocuments.active) }).where(eq(knowledgeDocuments.id, id.data));
  refresh();
}

export async function deleteDocumentAction(formData: FormData) {
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  await getDb().delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, id.data));
  refresh();
}
