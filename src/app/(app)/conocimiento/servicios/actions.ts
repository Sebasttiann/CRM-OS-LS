"use server";

import { revalidatePath } from "next/cache";
import { eq, max } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { resources, resourceServices, services } from "@/db/schema";
import type { FormState } from "@/lib/form-state";
import { requireAdmin } from "@/lib/session";

const serviceSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Escribe el nombre del servicio.").max(80),
  description: z.string().trim().max(500).optional(),
  durationMin: z.coerce.number().int("Duración en minutos enteros.").min(5, "Mínimo 5 minutos.").max(480, "Máximo 8 horas."),
  bufferMin: z.coerce.number().int().min(0).max(240, "El margen va de 0 a 240 minutos."),
  price: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.replace(",", ".") : ""))
    .pipe(z.union([z.literal(""), z.string().regex(/^\d+(\.\d{1,2})?$/, "Precio no válido (ej. 80 o 80.50).")])),
  active: z.string().optional(),
  bookableByAgent: z.string().optional(),
});

export async function saveServiceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = serviceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const d = parsed.data;

  const values = {
    name: d.name,
    description: d.description || null,
    durationMin: d.durationMin,
    bufferMin: d.bufferMin,
    priceCents: d.price === "" ? null : Math.round(Number(d.price) * 100),
    active: d.active === "on",
    bookableByAgent: d.bookableByAgent === "on",
  };

  const db = getDb();
  if (d.id) {
    if (!z.uuid().safeParse(d.id).success) return { error: "Servicio no válido." };
    await db.update(services).set(values).where(eq(services.id, d.id));
  } else {
    await db.transaction(async (tx) => {
      const [{ last }] = await tx.select({ last: max(services.position) }).from(services);
      const [created] = await tx
        .insert(services)
        .values({ ...values, position: (last ?? -1) + 1 })
        .returning();
      // Un servicio nuevo lo ofrecen todas las agendas activas.
      const all = await tx.select({ id: resources.id }).from(resources).where(eq(resources.active, true));
      if (all.length) {
        await tx.insert(resourceServices).values(all.map((r) => ({ resourceId: r.id, serviceId: created.id })));
      }
    });
  }
  revalidatePath("/conocimiento/servicios");
  return { ok: true };
}
