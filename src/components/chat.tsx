/** Burbujas de chat compartidas por la Bandeja y el Simulador. */
import { isPlaceholder, type Attachment, type MessageMedia } from "@/channels/media";
import { dayKey, formatDayHeader, formatTime } from "@/lib/format";

export type ChatMessage = {
  id: string;
  direction: "in" | "out";
  sender: "contact" | "agent" | "staff" | "system";
  body: string | null;
  media?: MessageMedia | null;
  status: string;
  error: string | null;
  createdAt: Date;
  staffName?: string | null;
};

const SENDER = { contact: "", agent: "IA", staff: "Equipo", system: "Sistema" } as const;

const KIND_LABEL = { image: "Imagen", audio: "Audio", video: "Video", file: "Archivo" } as const;

function AttachmentView({ attachment, src }: { attachment: Attachment; src: string }) {
  const label = attachment.name ?? KIND_LABEL[attachment.kind];
  // Sin URL (Simulador, o envío aún sin aviso del proveedor) solo se muestra el nombre.
  if (!attachment.url) return <p className="font-medium">📎 {label}</p>;
  if (attachment.kind === "image") {
    return (
      <a href={src} target="_blank" rel="noreferrer">
        {/* eslint-disable-next-line @next/next/no-img-element -- ruta privada con sesión: next/image no puede optimizarla */}
        <img src={src} alt={label} loading="lazy" className="max-h-64 rounded-lg" />
      </a>
    );
  }
  if (attachment.kind === "audio") return <audio controls preload="none" src={src} aria-label={label} className="w-64 max-w-full" />;
  if (attachment.kind === "video") return <video controls preload="none" src={src} aria-label={label} className="max-h-64 max-w-full rounded-lg" />;
  return (
    <a href={src} target="_blank" rel="noreferrer" className="font-medium underline">
      📎 {label}
    </a>
  );
}

/** `perspective`: en la Bandeja el equipo está a la derecha; en el Simulador, el cliente. */
export function ChatThread({ items, timezone, perspective }: { items: ChatMessage[]; timezone: string; perspective: "staff" | "contact" }) {
  if (items.length === 0) return <p className="py-8 text-center text-sm text-muted">Todavía no hay mensajes.</p>;
  const now = new Date(); // las páginas que lo usan son dinámicas
  return (
    <ol className="space-y-2">
      {items.map((m, i) => {
        const mine = perspective === "staff" ? m.direction === "out" : m.direction === "in";
        const label = m.sender === "staff" ? (m.staffName ?? SENDER.staff) : SENDER[m.sender];
        const newDay = i === 0 || dayKey(items[i - 1].createdAt, timezone) !== dayKey(m.createdAt, timezone);
        return (
          <li key={m.id} className="space-y-2">
            {newDay ? (
              <p className="flex justify-center py-1">
                <span className="rounded-full bg-surface px-3 py-0.5 text-xs text-muted shadow-soft ring-1 ring-line ring-inset">
                  {formatDayHeader(m.createdAt, timezone, now)}
                </span>
              </p>
            ) : null}
            <div className={`animate-pop flex ${mine ? "justify-end" : "justify-start"}`} style={{ transformOrigin: mine ? "bottom right" : "bottom left" }}>
              <div
                className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-soft ${
                  mine ? "rounded-br-sm bg-brand text-brand-fg" : "rounded-bl-sm bg-surface ring-1 ring-line ring-inset"
                }`}
              >
                {m.media?.attachments.map((a, index) => (
                  <div key={index} className="mb-1">
                    <AttachmentView attachment={a} src={`/api/media/${m.id}/${index}`} />
                  </div>
                ))}
                {m.media?.transcript ? <p className="whitespace-pre-wrap break-words text-xs italic">“{m.media.transcript}”</p> : null}
                {m.body && !(m.media?.attachments.length && isPlaceholder(m.body)) ? (
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                ) : null}
                <p className={`mt-1 flex items-center justify-end gap-1.5 text-[11px] ${mine ? "text-brand-fg/80" : "text-muted"}`}>
                  {label && m.direction === "out" ? <span className="font-medium">{label}</span> : null}
                  <span>{formatTime(m.createdAt, timezone)}</span>
                  {m.status === "failed" ? <span>· no se envió{m.error ? `: ${m.error}` : ""}</span> : null}
                </p>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
