"use client";

/** Zona de respuesta: aviso de la ventana de 24 h, plantillas y cuadro de escritura. */
import { useEffect, useState } from "react";
import { cx } from "@/components/ui";
import type { Channel } from "@/db/schema";
import { ReplyForm } from "./reply-form";
import { TemplatePicker } from "./template-picker";

const WINDOW_MS = 24 * 60 * 60 * 1000;
/** A partir de aquí el aviso se destaca para no quedarse sin ventana. */
const WARN_MS = 2 * 60 * 60 * 1000;

const amber = "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200";

function remaining(ms: number) {
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

type Props = {
  conversationId: string;
  /** Impide responder del todo (p. ej. WhatsApp sin conectar). */
  blockedReason?: string;
  /** Ausente en el Simulador, que no tiene ventana. */
  window24h?: { lastInboundAt: number | null; serverNow: number };
  channel: Channel;
  templates: boolean;
  contactName: string | null;
};

export function ReplyBox({ conversationId, blockedReason, window24h, channel, templates, contactName }: Props) {
  const [elapsed, setElapsed] = useState({ since: window24h?.serverNow, ms: 0 });
  const [picking, setPicking] = useState(false);
  const serverNow = window24h?.serverNow;

  // Cuenta desde la hora del servidor: no depende de que el reloj del equipo esté bien puesto.
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setElapsed({ since: serverNow, ms: Date.now() - started }), 15_000);
    return () => clearInterval(timer);
  }, [serverNow]);

  if (blockedReason) return <p className={cx("rounded-xl border px-3.5 py-2.5 text-sm", amber)}>{blockedReason}</p>;

  const now = serverNow === undefined ? 0 : serverNow + (elapsed.since === serverNow ? elapsed.ms : 0);
  const left = window24h?.lastInboundAt ? window24h.lastInboundAt + WINDOW_MS - now : 0;
  const closed = Boolean(window24h) && left <= 0;

  return (
    <div className="space-y-2">
      {window24h ? (
        <div
          role="status"
          className={cx("rounded-xl border px-3.5 py-2 text-xs", closed || left <= WARN_MS ? amber : "border-line bg-surface-2 text-muted")}
        >
          {closed ? (
            <>
              <p className="font-semibold">🕘 Ventana cerrada{templates ? " · usa una plantilla aprobada" : ""}</p>
              <p>
                {window24h.lastInboundAt
                  ? "Pasaron más de 24 horas desde el último mensaje del cliente."
                  : "El cliente todavía no ha escrito."}{" "}
                {templates ? "WhatsApp solo permite plantillas aprobadas hasta que vuelva a escribir." : "Podrás responder cuando vuelva a escribir."}
              </p>
            </>
          ) : (
            <p>
              🕘 Ventana de 24 h abierta · te quedan <span className="font-semibold">{remaining(left)}</span> para escribir libremente.
            </p>
          )}
        </div>
      ) : null}

      {templates ? (
        <>
          <button
            type="button"
            onClick={() => setPicking((v) => !v)}
            aria-expanded={picking}
            className="press rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium hover:bg-surface-2"
          >
            📄 Plantillas
          </button>
          {picking ? <TemplatePicker conversationId={conversationId} contactName={contactName} onClose={() => setPicking(false)} /> : null}
        </>
      ) : null}

      {/* Las notas de voz grabadas aquí solo las convierte Zernio para WhatsApp. */}
      <ReplyForm
        conversationId={conversationId}
        locked={closed}
        lockedHint={templates ? "Usa una plantilla aprobada" : "Ventana cerrada"}
        voice={channel === "whatsapp" || channel === "simulator"}
      />
    </div>
  );
}
