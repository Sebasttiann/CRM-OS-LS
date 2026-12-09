"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { FormMessage } from "@/components/form";
import { baseMime, MAX_UPLOAD_BYTES, UPLOAD_TYPES } from "@/channels/media";
import { replyAction } from "./actions";
import { EmojiPicker } from "./emoji-picker";

const iconButton =
  "press grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-foreground disabled:opacity-50";

const RECORDING_TYPES = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4"];
const EXTENSION: Record<string, string> = { "audio/ogg": "ogg", "audio/webm": "webm", "audio/mp4": "m4a" };
/** A 32 kbps, diez minutos quedan muy por debajo del máximo de subida. */
const MAX_RECORDING_SECONDS = 600;

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

type Props = { conversationId: string; locked?: boolean; lockedHint?: string; voice?: boolean; hint?: string };

export function ReplyForm({ conversationId, locked = false, lockedHint, voice = true, hint }: Props) {
  const [state, action, pending] = useActionState(replyAction, {});
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [localError, setLocalError] = useState<string>();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const discard = useRef(false);

  // Al enviarse bien se vacía el cuadro (si falla, se conserva lo escrito).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.ok) {
      setText("");
      setFile(null);
    }
  }

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (recording && seconds >= MAX_RECORDING_SECONDS) recorder.current?.stop();
  }, [recording, seconds]);

  // Al cambiar de conversación no se deja el micrófono abierto.
  useEffect(
    () => () => {
      discard.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
    },
    [],
  );

  useEffect(() => {
    if (!locked || recorder.current?.state !== "recording") return;
    discard.current = true;
    recorder.current.stop();
  }, [locked]);

  function send(attachment: File | null, body: string, voiceNote = false) {
    if (pending || locked) return;
    if (!body.trim() && !attachment) return;
    setLocalError(undefined);
    const form = new FormData();
    form.set("conversationId", conversationId);
    form.set("body", body);
    if (attachment) form.set("file", attachment);
    if (voiceNote) form.set("voiceNote", "1");
    startTransition(() => action(form));
  }

  function pickFile(chosen: File | undefined) {
    if (!chosen) return;
    if (chosen.size > MAX_UPLOAD_BYTES) return setLocalError("El archivo supera el máximo de 4 MB.");
    if (!UPLOAD_TYPES.includes(baseMime(chosen.type))) return setLocalError("Ese tipo de archivo no se puede enviar.");
    setLocalError(undefined);
    setFile(chosen);
  }

  async function startRecording() {
    setLocalError(undefined);
    const mimeType = typeof MediaRecorder === "undefined" ? undefined : RECORDING_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) return setLocalError("Este navegador no permite grabar audio.");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setLocalError("No se pudo usar el micrófono. Revisa el permiso del navegador.");
    }
    const chunks: Blob[] = [];
    const next = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
    next.ondataavailable = (e) => chunks.push(e.data);
    next.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setRecording(false);
      if (discard.current) return;
      const type = baseMime(mimeType);
      send(new File(chunks, `nota-de-voz.${EXTENSION[type]}`, { type }), "", true);
    };
    discard.current = false;
    recorder.current = next;
    setSeconds(0);
    setRecording(true);
    next.start();
  }

  function stopRecording(cancel: boolean) {
    discard.current = cancel;
    recorder.current?.stop();
  }

  function insertEmoji(emoji: string) {
    const el = textarea.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText(text.slice(0, start) + emoji + text.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  const canSend = !locked && Boolean(text.trim() || file);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send(file, text);
      }}
      className="space-y-1.5"
    >
      {file ? (
        <p className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm">
          <span className="truncate">
            {file.name} <span className="text-muted">({Math.max(1, Math.round(file.size / 1024))} KB)</span>
          </span>
          <button type="button" onClick={() => setFile(null)} className="shrink-0 text-muted hover:text-foreground">
            Quitar
          </button>
        </p>
      ) : null}

      {recording ? (
        <div className="flex items-center gap-2">
          <p role="status" className="flex min-h-10 flex-1 items-center gap-2 rounded-2xl border border-line bg-surface-2 px-4 text-sm">
            <span aria-hidden="true" className="size-2.5 animate-pulse rounded-full bg-red-600" />
            Grabando {clock(seconds)}
          </p>
          <button type="button" onClick={() => stopRecording(true)} className="press rounded-full px-3 py-2 text-sm text-muted hover:text-foreground">
            Cancelar
          </button>
          <button type="button" onClick={() => stopRecording(false)} className="press rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-fg shadow-soft">
            Enviar audio
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-1">
          <EmojiPicker onPick={insertEmoji} disabled={locked} />
          <button type="button" disabled={locked} onClick={() => fileInput.current?.click()} aria-label="Adjuntar archivo" title="Adjuntar archivo" className={iconButton}>
            <Icon>
              <path d="m21 12-8.6 8.6a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.9-2.8l8.3-8.3" />
            </Icon>
          </button>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept={UPLOAD_TYPES.join(",")}
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <textarea
            ref={textarea}
            name="body"
            rows={1}
            maxLength={4000}
            value={text}
            disabled={locked}
            onChange={(e) => setText(e.target.value)}
            aria-label="Escribe una respuesta"
            placeholder={locked ? lockedHint : "Mensaje…"}
            className="max-h-32 min-h-10 w-full min-w-0 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm outline-none transition placeholder:text-muted/70 focus:border-brand focus:ring-4 focus:ring-brand/15 disabled:cursor-not-allowed disabled:bg-surface-2"
            onKeyDown={(e) => {
              // Con teclado físico, Enter envía y Mayús+Enter hace salto de línea. En pantallas
              // táctiles Enter solo salta de línea: se envía con el botón.
              if (window.matchMedia("(pointer: coarse)").matches) return;
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(file, text);
              }
            }}
          />
          {canSend || pending || !voice ? (
            <button
              type="submit"
              disabled={pending || !canSend}
              aria-label={pending ? "Enviando…" : "Enviar"}
              className="press grid size-10 shrink-0 place-items-center rounded-full bg-brand text-brand-fg shadow-soft hover:brightness-105 disabled:opacity-60"
            >
              <Icon>
                <path d="m22 2-7 20-4-9-9-4Z" />
                <path d="M22 2 11 13" />
              </Icon>
            </button>
          ) : (
            <button type="button" disabled={locked} onClick={startRecording} aria-label="Grabar nota de voz" title="Grabar nota de voz" className={iconButton}>
              <Icon>
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4" />
              </Icon>
            </button>
          )}
        </div>
      )}

      <FormMessage error={localError ?? state.error} />
      {locked ? null : (
        <p className="hidden text-right text-[11px] text-muted sm:block">
          {pending ? "Enviando… · " : hint ? `${hint} · ` : ""}Enter envía · Mayús+Enter salto de línea
        </p>
      )}
    </form>
  );
}
