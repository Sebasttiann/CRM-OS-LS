"use client";

import { useEffect, useRef, useState } from "react";

const EMOJIS = (
  "😀 😃 😄 😁 😊 🙂 😉 😍 🥰 😘 😂 🤣 😅 😌 😎 🤩 🤔 🤗 😐 😶 😴 😷 🤒 🤕 😢 😭 😔 😟 😮 😱 " +
  "👍 👎 👌 ✌️ 🤞 🙏 👏 🙌 🤝 💪 👋 👉 👇 ☝️ ✋ " +
  "❤️ 💙 💚 💛 💜 ✨ ⭐ 🎉 🎁 🔥 💯 ✅ ❌ ⚠️ ❓ ❗ " +
  "📅 🕘 ⏰ 📍 📞 📱 ✉️ 📎 📄 📷 💳 💰 🦷 🩺 💊 🏥 ⚖️ 🏠 🚗 ☕"
).split(" ");

export function EmojiPicker({ onPick, disabled = false }: { onPick: (emoji: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-label="Emojis"
        aria-expanded={open}
        title="Emojis"
        className="press grid size-10 place-items-center rounded-full text-xl text-muted hover:bg-surface-2 hover:text-foreground disabled:opacity-50"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
        </svg>
      </button>
      {open && !disabled ? (
        <div className="animate-pop absolute bottom-12 left-0 z-20 grid max-h-52 w-64 grid-cols-7 gap-0.5 overflow-y-auto rounded-xl border border-line bg-surface p-2 shadow-soft">
          {EMOJIS.map((emoji) => (
            <button key={emoji} type="button" onClick={() => onPick(emoji)} className="press rounded-lg py-1 text-xl hover:bg-surface-2">
              {emoji}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
