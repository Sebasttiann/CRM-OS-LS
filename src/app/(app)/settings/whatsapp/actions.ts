"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { channelConnections } from "@/db/schema";
import { ChannelError } from "@/channels";
import { getZernioConnection, saveZernioConnection } from "@/channels/connection";
import { createZernioAdapter } from "@/channels/zernio";
import { canEncrypt } from "@/lib/crypto";
import type { FormState } from "@/lib/form-state";
import { requireAdmin } from "@/lib/session";

const schema = z.object({
  apiKey: z.string().trim().max(500).optional(),
  accountId: z.string().trim().min(3, "Pega el Account ID de tu cuenta de WhatsApp en Zernio.").max(200),
  instagramAccountId: z.string().trim().max(200).optional(),
  messengerAccountId: z.string().trim().max(200).optional(),
  webhookSecret: z.string().trim().max(200).optional(),
  displayName: z.string().trim().max(80).optional(),
  templateName: z.string().trim().max(120).optional(),
  templateLanguage: z.string().trim().max(10).optional(),
});

export async function saveWhatsappAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  if (!canEncrypt()) return { error: "Falta ENCRYPTION_KEY en las variables de entorno: sin ella no se pueden guardar credenciales." };
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const d = parsed.data;
  const db = getDb();
  const current = await getZernioConnection(db);
  const apiKey = d.apiKey || current?.apiKey;
  if (!apiKey) return { error: "Pega la clave de API de Zernio." };

  // Se valida contra Zernio antes de dar la conexión por buena.
  let status: "active" | "error" = "active";
  let lastError: string | null = null;
  const optional = { Instagram: d.instagramAccountId, Messenger: d.messengerAccountId };
  try {
    await createZernioAdapter({ apiKey, accountId: d.accountId }).ping();
  } catch (err) {
    status = "error";
    lastError = err instanceof ChannelError ? err.message : "No se pudo verificar la conexión con Zernio.";
  }
  // Un fallo en Instagram o Messenger no apaga WhatsApp: se avisa y se guarda lo demás.
  const warnings: string[] = [];
  for (const [label, accountId] of Object.entries(optional)) {
    if (!accountId) continue;
    try {
      await createZernioAdapter({ apiKey, accountId }).ping();
    } catch (err) {
      warnings.push(`${label}: ${err instanceof ChannelError ? err.message : "no se pudo verificar."}`);
    }
  }

  await saveZernioConnection(db, {
    apiKey,
    accountId: d.accountId,
    instagramAccountId: d.instagramAccountId || null,
    messengerAccountId: d.messengerAccountId || null,
    // Si no hay secreto, se genera uno (hay que copiarlo en Zernio).
    webhookSecret: d.webhookSecret || (current?.webhookSecret ? undefined : randomBytes(24).toString("base64url")),
    displayName: d.displayName || null,
    reminderTemplate: d.templateName ? { name: d.templateName, language: d.templateLanguage || "es" } : null,
    status,
    lastError: lastError ?? (warnings.join(" ") || null),
  });
  revalidatePath("/settings/whatsapp");
  revalidatePath("/status");
  if (status !== "active") return { error: `Guardado, pero la verificación falló: ${lastError}` };
  return warnings.length ? { error: `Guardado, pero revisa: ${warnings.join(" ")}` } : { ok: true };
}

export async function disconnectWhatsappAction() {
  await requireAdmin();
  await getDb().delete(channelConnections).where(eq(channelConnections.provider, "zernio"));
  revalidatePath("/settings/whatsapp");
  revalidatePath("/status");
}
