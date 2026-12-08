import { connection } from "next/server";
import { CopyButton } from "@/components/copy-button";
import { appUrl, isPublicUrl } from "@/lib/app-url";
import { pgCronSql } from "@/lib/cron-sql";
import { requireStaff } from "@/lib/session";
import { runSystemChecks, type CheckLevel } from "@/lib/system-checks";
import { Card, ListBox, PageHeader, SectionTitle } from "@/components/ui";

export const metadata = { title: "Estado del sistema · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

const icon: Record<CheckLevel, { symbol: string; label: string; className: string }> = {
  ok: { symbol: "✓", label: "Bien", className: "text-green-600 dark:text-green-400" },
  warn: { symbol: "!", label: "Atención", className: "text-amber-600 dark:text-amber-400" },
  error: { symbol: "✕", label: "Error", className: "text-red-600 dark:text-red-400" },
};

export default async function StatusPage() {
  await connection();
  const me = await requireStaff();
  const checks = await runSystemChecks();
  const problems = checks.filter((c) => c.level !== "ok").length;
  const cronOk = checks.find((c) => c.id === "cron")?.level === "ok";
  const url = appUrl();
  const showCronSql = me.role === "admin" && process.env.LOCAL_MODE !== "1" && isPublicUrl(url);
  const cronSql = showCronSql ? pgCronSql(url) : "";

  return (
    <div className="space-y-8">
      <PageHeader
        title="Estado del sistema"
        description={problems === 0 ? "Todo está en orden." : `${problems} punto(s) requieren atención.`}
      />
      <ListBox>
        {checks.map((c) => (
          <li key={c.id} className="flex gap-3 p-4">
            <span className={`mt-0.5 w-5 text-center font-bold ${icon[c.level].className}`} title={icon[c.level].label} aria-label={icon[c.level].label}>
              {icon[c.level].symbol}
            </span>
            <div className="space-y-1">
              <p className="font-medium">{c.label}</p>
              <p className="text-sm text-muted">{c.detail}</p>
              {c.fix ? <p className="text-sm text-amber-700 dark:text-amber-400">Qué hacer: {c.fix}</p> : null}
            </div>
          </li>
        ))}
      </ListBox>

      {showCronSql ? (
        <section className="space-y-3">
          <SectionTitle description="Solo si usas Supabase. Con Docker, Coolify o `npm run serve` el cron ya corre dentro de la app.">
            Programar el cron en Supabase {cronOk ? "(ya funciona)" : ""}
          </SectionTitle>
          <Card className="space-y-3">
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>Copia el SQL.</li>
              <li>En Supabase abre <strong>SQL Editor → New query</strong> y pégalo.</li>
              <li>Reemplaza <code>PEGA_AQUI_TU_CRON_SECRET</code> por tu <code>CRON_SECRET</code> (el de las variables de entorno). No lo compartas.</li>
              <li>Pulsa <strong>Run</strong>. En un minuto, “Cron (recordatorios)” se pone en verde aquí.</li>
            </ol>
            <CopyButton text={cronSql} label="Copiar SQL de pg_cron" />
            <pre className="max-h-72 overflow-auto rounded-xl bg-surface-2 p-3 text-xs leading-relaxed ring-1 ring-line ring-inset">{cronSql}</pre>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
