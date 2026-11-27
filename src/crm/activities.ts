import type { Db } from "@/db/client";
import { activities, type ACTIVITY_KINDS } from "@/db/schema";

/** Deja constancia en la línea de tiempo del contacto. `actor`: 'system', 'agent' o id de staff. */
export async function logActivity(
  db: Db,
  input: { contactId: string; kind: (typeof ACTIVITY_KINDS)[number]; body: string; actor?: string },
) {
  await db.insert(activities).values({
    contactId: input.contactId,
    kind: input.kind,
    body: input.body,
    actor: input.actor ?? "system",
  });
}
