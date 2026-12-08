import Link from "next/link";
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { pipelineStages } from "@/db/schema";
import { listContacts } from "@/crm/contacts";
import { ageOn, dayKey, formatDate, formatPlainDate } from "@/lib/format";
import { initialsOf } from "@/lib/initials";
import { getNicheContext } from "@/lib/niche-context";
import { requireStaff } from "@/lib/session";
import { Badge, ButtonLink, Card, cx } from "@/components/ui";
import { AutoSubmitSelect } from "./auto-submit-select";
import { ContactForm } from "./contact-form";

export const metadata = { title: "Contactos · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

const PAGE = 50;
const control = "rounded-xl border border-line bg-surface px-3.5 py-2 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15";

export default async function ContactsPage({ searchParams }: PageProps<"/contactos">) {
  await connection();
  await requireStaff();
  const db = getDb();
  const { business, words, customFields } = await getNicheContext(db);
  const tz = business.timezone;
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const stages = await db.select().from(pipelineStages).orderBy(asc(pipelineStages.position));
  const stageId = typeof params.etapa === "string" && stages.some((s) => s.id === params.etapa) ? params.etapa : undefined;
  const page = Math.max(1, Number(params.pagina) || 1);
  const adding = params.nuevo === "1";
  const { rows, total } = await listContacts(db, { q, stageId, limit: PAGE, offset: (page - 1) * PAGE });
  const stageName = new Map(stages.map((s) => [s.id, s.name]));
  const today = dayKey(new Date(), tz); // página dinámica (connection())
  const word = words.contact.toLowerCase();

  const link = (extra: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    const merged = { q: q || undefined, etapa: stageId, ...extra };
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    const s = sp.toString();
    return s ? `/contactos?${s}` : "/contactos";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.7rem]">{words.contacts}</h1>
          <p className="text-sm text-muted">{total} en total{q || stageId ? " (filtrados)" : ""}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <form role="search" className="flex min-w-0 flex-1 gap-2 sm:flex-none">
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Buscar…"
              aria-label="Buscar por nombre, teléfono o correo"
              className={cx(control, "min-w-0 flex-1 sm:w-64")}
            />
            <AutoSubmitSelect name="etapa" defaultValue={stageId ?? ""} aria-label="Filtrar por etapa" className={cx(control, "pr-8")}>
              <option value="">Toda etapa</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </AutoSubmitSelect>
          </form>
          <ButtonLink href={adding ? link({}) : link({ nuevo: "1" })} variant={adding ? "secondary" : "primary"}>
            {adding ? "Cancelar" : `+ Agregar ${word}`}
          </ButtonLink>
        </div>
      </div>

      {adding ? (
        <Card className="animate-enter">
          <h2 className="mb-4 font-semibold">Nuevo {word}</h2>
          <ContactForm customFields={customFields} />
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        {rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">
            {q || stageId ? "Nadie coincide con la búsqueda." : `Aún no hay ${words.contacts.toLowerCase()}.`}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs font-medium text-muted">
                  <th scope="col" className="px-5 py-3 font-medium">Nombre</th>
                  <th scope="col" className="hidden px-4 py-3 font-medium sm:table-cell">Teléfono</th>
                  <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">Correo</th>
                  <th scope="col" className="hidden px-4 py-3 font-medium lg:table-cell">Fecha de nacimiento</th>
                  <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">Creado</th>
                  <th scope="col" className="w-12 px-4 py-3"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((c, i) => {
                  const name = c.fullName ?? "Sin nombre";
                  return (
                    <tr key={c.id} className="animate-enter group transition-colors hover:bg-surface-2" style={{ "--i": Math.min(i, 12) } as React.CSSProperties}>
                      <td className="px-5 py-3">
                        <Link href={`/contactos/${c.id}`} className="flex items-center gap-3">
                          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/15 text-xs font-semibold text-brand-ink">
                            {initialsOf(name)}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium group-hover:underline">{name}</span>
                            <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                              <span className="sm:hidden">{c.phone ?? c.email ?? ""}</span>
                              <span className="hidden sm:inline">{c.stageId ? stageName.get(c.stageId) : "Sin etapa"}</span>
                              {c.needsHuman ? <Badge tone="amber" className="px-2 py-0 text-[11px]">Requiere atención</Badge> : null}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="hidden whitespace-nowrap px-4 py-3 tabular-nums sm:table-cell">{c.phone ?? <span className="text-muted">—</span>}</td>
                      <td className="hidden max-w-56 truncate px-4 py-3 md:table-cell">{c.email ?? <span className="text-muted">—</span>}</td>
                      <td className="hidden whitespace-nowrap px-4 py-3 lg:table-cell">
                        {c.birthDate ? (
                          <>
                            {formatPlainDate(c.birthDate)} <span className="text-muted">· {ageOn(c.birthDate, today)} años</span>
                          </>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="hidden whitespace-nowrap px-4 py-3 text-muted md:table-cell">{formatDate(c.createdAt, tz)}</td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/contactos/${c.id}`}
                          aria-label={`Abrir ficha de ${name}`}
                          className="press inline-grid size-8 place-items-center rounded-lg text-muted hover:bg-surface hover:text-foreground"
                        >
                          <span aria-hidden="true" className="text-base leading-none">⋯</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {total > PAGE ? (
        <div className="flex items-center justify-between text-sm">
          {page > 1 ? <Link href={link({ pagina: String(page - 1) })} className="hover:underline">← Anteriores</Link> : <span />}
          <span className="text-muted">Página {page} de {Math.ceil(total / PAGE)}</span>
          {page * PAGE < total ? <Link href={link({ pagina: String(page + 1) })} className="hover:underline">Siguientes →</Link> : <span />}
        </div>
      ) : null}
    </div>
  );
}
