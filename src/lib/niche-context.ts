/** Paquete de nicho activo (vocabulario y campos personalizados), leído de la base. */
import type { Db } from "@/db/client";
import { nichePackSchema, type NichePack } from "@/niche/schema";
import { getBusiness } from "@/scheduling/availability";
import { terminologyOf } from "./terminology";

export async function getNicheContext(db: Db) {
  const business = await getBusiness(db);
  const parsed = nichePackSchema.safeParse(business.nichePack);
  const customFields: NichePack["custom_fields"] = parsed.success ? parsed.data.custom_fields : [];
  return { business, words: terminologyOf(business.nichePack), customFields };
}
