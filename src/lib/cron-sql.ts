/**
 * SQL para que Supabase llame al tick cada minuto (pg_cron + pg_net). Se pega en su SQL Editor.
 * El secreto NO se incluye: la persona lo pega a mano (no se muestra en pantalla).
 */
export const CRON_JOB_NAME = "crm-light-tick";
export const CRON_SECRET_PLACEHOLDER = "PEGA_AQUI_TU_CRON_SECRET";

export function pgCronSql(baseUrl: string): string {
  const url = `${baseUrl.replace(/\/+$/, "")}/api/cron/tick`.replace(/'/g, "''");
  return `-- CRM Opensource: llamar al tick cada minuto (recordatorios, agente pendiente y latido).
-- 1) Reemplaza ${CRON_SECRET_PLACEHOLDER} por el valor de CRON_SECRET de tu despliegue.
-- 2) Supabase → SQL Editor → New query → pega esto → Run. Puedes ejecutarlo de nuevo sin problema.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = '${CRON_JOB_NAME}';

select cron.schedule(
  '${CRON_JOB_NAME}',
  '* * * * *',
  $$
  select net.http_post(
    url := '${url}',
    headers := jsonb_build_object('Authorization', 'Bearer ${CRON_SECRET_PLACEHOLDER}'),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- Para quitarlo: select cron.unschedule('${CRON_JOB_NAME}');
`;
}
