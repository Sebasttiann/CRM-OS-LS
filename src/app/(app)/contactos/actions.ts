"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { logActivity } from "@/crm/activities";
import { changeStage, ContactError, createContact, updateContact } from "@/crm/contacts";
import type { FormState } from "@/lib/form-state";
import { getNicheContext } from "@/lib/niche-context";
import { requireStaff } from "@/lib/session";

/** Separa los campos `cf_<clave>` (personalizados del nicho) del resto. */
function splitForm(formData: FormData) {
  const base: Record<string, string> = {};
  const custom: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value !== "string") continue;
    if (key.startsWith("cf_")) custom[key.slice(3)] = value;
    else base[key] = value;
  }
  return { base, custom };
}

const uuid = z.uuid();

export async function createContactAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const db = getDb();
  const { customFields } = await getNicheContext(db);
  const { base, custom } = splitForm(formData);
  let id: string;
  try {
    const created = await createContact(
      db,
      { fullName: base.fullName ?? "", phone: base.phone, email: base.email, birthDate: base.birthDate, notes: base.notes, customFields: custom },
      customFields,
    );
    id = created.id;
  } catch (err) {
    if (err instanceof ContactError) return { error: err.message };
    throw err;
  }
  revalidatePath("/contactos");
  redirect(`/contactos/${id}`);
}

export async function updateContactAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff();
  const db = getDb();
  const { customFields } = await getNicheContext(db);
  const { base, custom } = splitForm(formData);
  if (!uuid.safeParse(base.id).success) return { error: "Contacto no válido." };
  const stageId = base.stageId ? base.stageId : null;
  if (stageId && !uuid.safeParse(stageId).success) return { error: "Etapa no válida." };
  // Los checkbox no marcados no llegan en el formulario: se mandan como "false".
  for (const def of customFields) if (def.type === "boolean" && !(def.key in custom)) custom[def.key] = "false";

  try {
    await updateContact(
      db,
      base.id,
      {
        fullName: base.fullName ?? "",
        phone: base.phone,
        email: base.email,
        birthDate: base.birthDate,
        notes: base.notes,
        stageId,
        customFields: custom,
        agentEnabled: base.agentEnabled === "on",
      },
      customFields,
      me.staffId,
    );
  } catch (err) {
    if (err instanceof ContactError) return { error: err.message };
    throw err;
  }
  revalidatePath(`/contactos/${base.id}`);
  revalidatePath("/contactos");
  revalidatePath("/pipeline");
  return { ok: true };
}

const noteSchema = z.object({ contactId: z.uuid(), body: z.string().trim().min(1, "Escribe la nota.").max(2000) });

export async function addNoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff();
  const parsed = noteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  await logActivity(getDb(), { contactId: parsed.data.contactId, kind: "note", body: parsed.data.body, actor: me.staffId });
  revalidatePath(`/contactos/${parsed.data.contactId}`);
  return { ok: true };
}

const stageSchema = z.object({ contactId: z.uuid(), stageId: z.uuid() });

/** Mover de etapa (desde el pipeline). */
export async function moveStageAction(formData: FormData) {
  const me = await requireStaff();
  const parsed = stageSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  await changeStage(getDb(), parsed.data.contactId, parsed.data.stageId, me.staffId);
  revalidatePath("/pipeline");
  revalidatePath("/bandeja", "layout");
  revalidatePath(`/contactos/${parsed.data.contactId}`);
}
