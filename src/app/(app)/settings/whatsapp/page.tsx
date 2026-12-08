import { connection } from "next/server";
import { getDb } from "@/db/client";
import { Badge, Card, Notice, SectionTitle } from "@/components/ui";
import { getZernioConnection } from "@/channels/connection";
import { appUrl, isPublicUrl } from "@/lib/app-url";
import { maskSecret } from "@/lib/crypto";
import { requireAdmin } from "@/lib/session";
import { disconnectWhatsappAction } from "./actions";
import { WhatsappForm } from "./whatsapp-form";

export const metadata = { title: "WhatsApp · Ajustes · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

const STATUS = {
  active: { label: "Conectado", tone: "green" },
  error: { label: "Con error", tone: "red" },
  pending: { label: "Sin verificar", tone: "amber" },
} as const;

export default async function WhatsappPage() {
  await connection();
  await requireAdmin();
  const conn = await getZernioConnection(getDb());
  const baseUrl = appUrl();
  const webhookUrl = `${baseUrl}/api/webhooks/zernio`;
  const isLocal = !isPublicUrl(baseUrl);

  return (
    <div className="space-y-10">
      <Card className="max-w-2xl space-y-2">
        <p className="flex items-center gap-2 font-medium">
          WhatsApp, Instagram y Messenger vía Zernio {conn ? <Badge tone={STATUS[conn.status].tone}>{STATUS[conn.status].label}</Badge> : <Badge>Sin conectar</Badge>}
        </p>
        {conn?.lastError ? <p className="text-sm text-red-600 dark:text-red-400">{conn.lastError}</p> : null}
        <p className="text-sm text-muted">
          Prueba todo primero con el Simulador: el agente funciona igual. WhatsApp es el último paso.
        </p>
      </Card>

      <WhatsappForm
        values={{
          accountId: conn?.accountId ?? "",
          instagramAccountId: conn?.settings.instagramAccountId ?? "",
          messengerAccountId: conn?.settings.messengerAccountId ?? "",
          displayName: conn?.displayName ?? "",
          templateName: conn?.settings.reminderTemplate?.name ?? "",
          templateLanguage: conn?.settings.reminderTemplate?.language ?? "es",
        }}
        keyStatus={conn?.apiKey ? `guardada (${maskSecret(conn.apiKey)})` : "sin configurar"}
        hasSecret={Boolean(conn?.webhookSecret)}
      />

      <section className="max-w-2xl space-y-3">
        <SectionTitle description="En Zernio → Webhooks crea uno con esta URL, este secreto y los eventos message.received, message.sent, message.delivered, message.read y message.failed.">
          4 · Configurar el webhook en Zernio
        </SectionTitle>
        <Card className="space-y-2 text-sm">
          <p><span className="text-muted">URL:</span> <code className="break-all">{webhookUrl}</code></p>
          {conn?.webhookSecret ? (
            <details>
              <summary className="cursor-pointer opacity-80">Mostrar secreto (no lo compartas)</summary>
              <code className="mt-2 block break-all">{conn.webhookSecret}</code>
            </details>
          ) : (
            <p className="text-muted">El secreto aparece aquí después de guardar.</p>
          )}
        </Card>
        {isLocal ? (
          <Notice tone="amber">
            Estás en tu PC (modo local): Zernio no puede llegar a <code>localhost</code>. Para recibir mensajes reales
            despliega la app (ver docs/DESPLIEGUE.md) o usa un túnel como Cloudflare Tunnel y pon su URL en APP_URL.
          </Notice>
        ) : null}
      </section>

      {conn ? (
        <form action={disconnectWhatsappAction}>
          <button type="submit" className="text-sm text-red-600 hover:underline">Desconectar WhatsApp (borra las credenciales guardadas)</button>
        </form>
      ) : null}
    </div>
  );
}
