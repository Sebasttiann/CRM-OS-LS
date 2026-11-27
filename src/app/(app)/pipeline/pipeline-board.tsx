"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { moveStageAction } from "../contactos/actions";

type Stage = { id: string; name: string; kind: "open" | "won" | "lost" };
type Card = { id: string; fullName: string | null; phone: string | null; stageId: string | null; needsHuman: boolean };

const PER_STAGE = 100;
const KIND_STYLE = { open: "border-t-brand", won: "border-t-green-500", lost: "border-t-gray-400" } as const;

/**
 * Tablero del pipeline. Dos formas de mover una tarjeta:
 *  - arrastrarla a otra columna (ratón), o
 *  - el selector de cada tarjeta (teclado, lector de pantalla y pantallas táctiles).
 * El movimiento se ve al instante (optimista) y se revierte si el servidor lo rechaza.
 */
export function PipelineBoard({ stages, contacts, contactWord }: { stages: Stage[]; contacts: Card[]; contactWord: string }) {
  const [cards, applyMove] = useOptimistic(contacts, (state, move: { id: string; stageId: string }) =>
    state.map((c) => (c.id === move.id ? { ...c, stageId: move.stageId } : c)),
  );
  const [, startTransition] = useTransition();
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  function move(id: string, stageId: string) {
    const card = cards.find((c) => c.id === id);
    if (!card || card.stageId === stageId) return;
    startTransition(async () => {
      applyMove({ id, stageId });
      const form = new FormData();
      form.set("contactId", id);
      form.set("stageId", stageId);
      await moveStageAction(form);
    });
  }

  return (
    <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4">
      {stages.map((stage) => {
        const items = cards.filter((c) => c.stageId === stage.id);
        const isOver = over === stage.id && dragging !== null;
        return (
          <section
            key={stage.id}
            aria-label={`Etapa ${stage.name}`}
            onDragOver={(e) => {
              if (!dragging) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setOver(stage.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === stage.id ? null : o));
            }}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData("text/plain");
              setOver(null);
              setDragging(null);
              if (id) move(id, stage.id);
            }}
            className={`animate-enter flex w-64 shrink-0 snap-start flex-col rounded-2xl border border-t-4 transition-[background-color,border-color,transform] duration-200 ${KIND_STYLE[stage.kind]} ${isOver ? "scale-[1.015] border-brand bg-brand/10" : "border-line bg-surface-2/70"}`}
          >
            <h2 className="flex items-center justify-between px-3 py-2 text-sm font-semibold">
              {stage.name} <Badge className="font-normal">{items.length}</Badge>
            </h2>
            <ul className="flex-1 space-y-2 px-2 pb-2">
              {items.slice(0, PER_STAGE).map((c) => (
                <li
                  key={c.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", c.id);
                    e.dataTransfer.effectAllowed = "move";
                    setDragging(c.id);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setOver(null);
                  }}
                  className={`cursor-grab space-y-2 lift rounded-xl border border-line bg-surface p-2.5 shadow-soft text-sm active:cursor-grabbing ${dragging === c.id ? "opacity-40" : ""}`}
                >
                  <Link href={`/contactos/${c.id}`} draggable={false} className="block font-medium hover:underline">
                    {c.fullName ?? "Sin nombre"}
                  </Link>
                  {c.phone ? <p className="text-xs text-muted">{c.phone}</p> : null}
                  {c.needsHuman ? <p className="text-xs text-amber-700 dark:text-amber-400">Requiere atención</p> : null}
                  <select
                    value={stage.id}
                    aria-label={`Mover a ${c.fullName ?? contactWord.toLowerCase()} a otra etapa`}
                    onChange={(e) => move(c.id, e.target.value)}
                    className="w-full rounded-md border border-line bg-transparent px-2 py-1 text-xs"
                  >
                    {stages.map((s) => (
                      <option key={s.id} value={s.id}>{s.id === stage.id ? `En: ${s.name}` : `Mover a: ${s.name}`}</option>
                    ))}
                  </select>
                </li>
              ))}
              {items.length > PER_STAGE ? <li className="px-1 text-xs text-muted">y {items.length - PER_STAGE} más (usa el filtro en Contactos)</li> : null}
              {items.length === 0 ? (
                <li className="px-1 py-4 text-center text-xs text-muted">{isOver ? "Suelta aquí" : "Vacío"}</li>
              ) : null}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
