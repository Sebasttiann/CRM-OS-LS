"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChannelBadge, ChannelIcon } from "@/components/channel-icon";
import { cx } from "@/components/ui";
import type { Channel } from "@/db/schema";
import { initialsOf } from "@/lib/initials";

const CHANNEL_FILTERS = [
  { value: "", label: "Todos" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "messenger", label: "Messenger" },
  { value: "instagram", label: "Instagram" },
] as const;

export type InboxRow = {
  id: string;
  name: string;
  phone: string | null;
  channel: Channel;
  preview: string;
  time: string;
  unread: number;
  paused: boolean;
  stageId: string | null;
  stageName: string | null;
};


/** Columna izquierda de la Bandeja: buscador, filtros y conversaciones. Filtra en el navegador. */
export function InboxList({ rows, stages }: { rows: InboxRow[]; stages: { id: string; name: string }[] }) {
  const pathname = usePathname();
  const activeId = pathname.startsWith("/bandeja/") ? pathname.split("/")[2] : null;
  const [query, setQuery] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [stage, setStage] = useState("");
  const [channel, setChannel] = useState<Channel | "">("");

  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (!onlyUnread || r.unread > 0) &&
      (!stage || r.stageId === stage) &&
      (!channel || r.channel === channel) &&
      (!q || r.name.toLowerCase().includes(q) || (r.phone ?? "").includes(q)),
  );
  const unreadTotal = rows.reduce((n, r) => n + (r.unread > 0 ? 1 : 0), 0);

  return (
    <aside
      aria-label="Conversaciones"
      className={cx("min-h-0 w-full flex-col border-line bg-surface lg:flex lg:w-80 lg:shrink-0 lg:border-r xl:w-[22rem]", activeId ? "hidden" : "flex")}
    >
      <div className="space-y-3 border-b border-line p-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold tracking-tight">
            Bandeja <span className="ml-1 text-sm font-normal text-muted">{rows.length}</span>
          </h1>
          <Link href="/simulador" className="text-xs text-muted hover:text-foreground hover:underline">Simulador</Link>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre o teléfono…"
          aria-label="Buscar conversación"
          className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-sm outline-none transition placeholder:text-muted/70 focus:border-brand focus:ring-4 focus:ring-brand/15"
        />
        <div role="group" aria-label="Filtrar por canal" className="flex gap-1.5">
          {CHANNEL_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setChannel(f.value)}
              aria-pressed={channel === f.value}
              title={f.label}
              className={cx(
                "press flex min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-lg border px-0.5 py-1.5 text-[11px]",
                channel === f.value ? "border-brand bg-brand/10 font-semibold" : "border-line bg-surface hover:bg-surface-2",
              )}
            >
              {f.value ? <ChannelIcon channel={f.value} /> : null}
              <span className="max-w-full truncate">{f.label}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => setOnlyUnread(false)}
            aria-pressed={!onlyUnread}
            className={cx("press rounded-full border px-3 py-1 text-xs", !onlyUnread ? "border-brand bg-brand text-brand-fg" : "border-line bg-surface hover:bg-surface-2")}
          >
            Todas <span className="opacity-80">{rows.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setOnlyUnread(true)}
            aria-pressed={onlyUnread}
            className={cx("press rounded-full border px-3 py-1 text-xs", onlyUnread ? "border-brand bg-brand text-brand-fg" : "border-line bg-surface hover:bg-surface-2")}
          >
            No leídas <span className="opacity-80">{unreadTotal}</span>
          </button>
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            aria-label="Filtrar por etapa"
            className="ml-auto min-w-0 flex-1 rounded-full border border-line bg-surface px-2.5 py-1 text-xs"
          >
            <option value="">Toda etapa</option>
            {stages.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <li className="p-6 text-center text-sm text-muted">
            {rows.length === 0 ? "Aún no hay conversaciones. Prueba el Simulador." : "Nada coincide con el filtro."}
          </li>
        ) : null}
        {visible.map((r) => {
          const active = r.id === activeId;
          return (
            <li key={r.id}>
              <Link
                href={`/bandeja/${r.id}`}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex gap-3 border-l-2 px-4 py-3 transition-colors hover:bg-surface-2",
                  active ? "border-brand bg-brand/10" : "border-transparent",
                )}
              >
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/15 text-sm font-semibold text-brand-ink">
                  {initialsOf(r.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cx("truncate text-sm", r.unread > 0 ? "font-semibold" : "font-medium")}>{r.name}</span>
                    <span className="shrink-0 text-[11px] text-muted">{r.time}</span>
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className={cx("truncate text-[13px]", r.unread > 0 ? "text-foreground" : "text-muted")}>{r.preview}</span>
                    {r.unread > 0 ? (
                      <span className="min-w-5 shrink-0 rounded-full bg-brand px-1.5 text-center text-[11px] font-semibold leading-5 text-brand-fg">{r.unread}</span>
                    ) : null}
                  </span>
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted ring-1 ring-line ring-inset">
                      <ChannelBadge channel={r.channel} />
                    </span>
                    {r.stageName ? <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted ring-1 ring-line ring-inset">{r.stageName}</span> : null}
                    {r.paused ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800 dark:bg-amber-950 dark:text-amber-200">IA pausada</span> : null}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
