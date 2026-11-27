"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { APPOINTMENT_STATUSES, contacts } from "@/db/schema";
import type { FormState } from "@/lib/form-state";
import { requireStaff } from "@/lib/session";
import { bookAppointment, getBusiness, SchedulingError, setAppointmentStatus } from "@/scheduling/availability";
import { dateKey, localDateOf, startOfWeek } from "@/scheduling/time";

const statusSchema = z.object({
  id: z.uuid(),
  status: z.enum(APPOINTMENT_STATUSES),
  reason: z.string().max(300).optional(),
});

export async function changeStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff();
  const parsed = statusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Datos no válidos." };
  try {
    await setAppointmentStatus(getDb(), parsed.data.id, parsed.data.status, parsed.data.reason, me.staffId);
  } catch (err) {
    if (err instanceof SchedulingError) return { error: err.message };
    throw err;
  }
  revalidatePath("/agenda");
  return { ok: true };
}

const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s().-]/g, ""))
  .pipe(z.string().regex(/^\+?\d{7,15}$/, "El teléfono debe tener entre 7 y 15 dígitos (con código de país, p. ej. +51…)."));

const bookSchema = z
  .object({
    serviceId: z.uuid("Elige un servicio."),
    slot: z.string().min(1, "Elige un horario."),
    contactId: z.string().optional(),
    newName: z.string().trim().max(120).optional(),
    newPhone: z.string().optional(),
    notes: z.string().max(1000).optional(),
  })
  .refine((d) => d.contactId || d.newName, { message: "Elige a la persona o escribe su nombre.", path: ["contactId"] });

/** `slot` = "<resourceId>|<ISO inicio>" */
export async function bookAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff();
  const parsed = bookSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const data = parsed.data;

  const [resourceId, iso] = data.slot.split("|");
  const startsAt = new Date(iso);
  if (!z.uuid().safeParse(resourceId).success || Number.isNaN(startsAt.getTime())) {
    return { error: "Horario no válido." };
  }

  const db = getDb();
  let contactId = data.contactId && data.contactId !== "new" ? data.contactId : undefined;
  if (contactId && !z.uuid().safeParse(contactId).success) return { error: "Persona no válida." };

  try {
    if (!contactId) {
      if (!data.newName) return { error: "Escribe el nombre de la persona." };
      let phone: string | null = null;
      if (data.newPhone?.trim()) {
        const p = phoneSchema.safeParse(data.newPhone);
        if (!p.success) return { error: p.error.issues[0]?.message };
        phone = p.data.startsWith("+") ? p.data : `+${p.data}`;
      }
      const [created] = await db
        .insert(contacts)
        .values({ fullName: data.newName, phone, source: "manual" })
        .onConflictDoNothing({ target: contacts.phone })
        .returning();
      if (!created) return { error: "Ya existe alguien con ese teléfono: elígelo de la lista." };
      contactId = created.id;
    }

    await bookAppointment(db, {
      contactId,
      serviceId: data.serviceId,
      resourceId,
      startsAt,
      source: "staff",
      createdBy: me.staffId,
      notes: data.notes,
      ignoreNotice: true,
    });
  } catch (err) {
    if (err instanceof SchedulingError) return { error: err.message };
    throw err;
  }

  const business = await getBusiness(db);
  revalidatePath("/agenda");
  redirect(`/agenda?semana=${dateKey(startOfWeek(localDateOf(business.timezone, startsAt)))}`);
}
