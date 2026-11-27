/** Conexión de WhatsApp vía Zernio: credenciales cifradas en la base (una por instalación). */
import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { channelConnections, type Channel, type ConnectionSettings } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";

export type ZernioConnection = {
  id: string;
  status: "pending" | "active" | "error";
  apiKey: string | null;
  accountId: string | null;
  webhookSecret: string | null;
  settings: ConnectionSettings;
  displayName: string | null;
  lastError: string | null;
};

function safeDecrypt(value: string | null): string | null {
  if (!value) return null;
  try {
    return decrypt(value);
  } catch {
    return null;
  }
}

export async function getZernioConnection(db: Db): Promise<ZernioConnection | null> {
  const [row] = await db
    .select()
    .from(channelConnections)
    .where(eq(channelConnections.provider, "zernio"))
    .orderBy(desc(channelConnections.createdAt))
    .limit(1);
  if (!row) return null;
  const creds = safeDecrypt(row.credentialsEncrypted);
  let apiKey: string | null = null;
  try {
    apiKey = creds ? (JSON.parse(creds) as { apiKey?: string }).apiKey ?? null : null;
  } catch {
    apiKey = null;
  }
  return {
    id: row.id,
    status: row.status,
    apiKey,
    accountId: row.settings.accountId ?? null,
    webhookSecret: safeDecrypt(row.webhookSecretEncrypted) ?? process.env.ZERNIO_WEBHOOK_SECRET?.trim() ?? null,
    settings: row.settings,
    displayName: row.displayName,
    lastError: row.lastError,
  };
}

/** Crea o actualiza la conexión. Los campos vacíos no pisan lo guardado. */
export async function saveZernioConnection(
  db: Db,
  input: {
    apiKey?: string;
    accountId: string;
    instagramAccountId?: string | null;
    messengerAccountId?: string | null;
    webhookSecret?: string;
    displayName?: string | null;
    reminderTemplate?: ConnectionSettings["reminderTemplate"] | null;
    status: ZernioConnection["status"];
    lastError?: string | null;
  },
) {
  const current = await getZernioConnection(db);
  const apiKey = input.apiKey || current?.apiKey;
  if (!apiKey) throw new Error("Falta la clave de API de Zernio.");
  const settings: ConnectionSettings = {
    accountId: input.accountId,
    ...(input.instagramAccountId ? { instagramAccountId: input.instagramAccountId } : {}),
    ...(input.messengerAccountId ? { messengerAccountId: input.messengerAccountId } : {}),
    ...(input.reminderTemplate ? { reminderTemplate: input.reminderTemplate } : {}),
  };
  const values = {
    provider: "zernio" as const,
    channel: "whatsapp",
    displayName: input.displayName ?? current?.displayName ?? null,
    credentialsEncrypted: encrypt(JSON.stringify({ apiKey })),
    webhookSecretEncrypted: input.webhookSecret
      ? encrypt(input.webhookSecret)
      : current?.webhookSecret
        ? encrypt(current.webhookSecret)
        : null,
    settings,
    status: input.status,
    lastError: input.lastError ?? null,
  };
  if (current) {
    await db.update(channelConnections).set(values).where(eq(channelConnections.id, current.id));
  } else {
    await db.insert(channelConnections).values(values);
  }
}

/** Cuenta de Zernio por la que se habla en cada canal. */
export function accountForChannel(conn: Pick<ZernioConnection, "accountId" | "settings">, channel: Channel): string | null {
  if (channel === "instagram") return conn.settings.instagramAccountId ?? null;
  if (channel === "messenger") return conn.settings.messengerAccountId ?? null;
  return conn.accountId;
}

export async function setConnectionStatus(db: Db, id: string, status: ZernioConnection["status"], lastError: string | null) {
  await db.update(channelConnections).set({ status, lastError }).where(eq(channelConnections.id, id));
}
