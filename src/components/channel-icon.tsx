/** Icono y nombre de cada canal, para saber de un vistazo por dónde escribe cada persona. */
import { CHANNEL_LABEL } from "@/channels/labels";
import type { Channel } from "@/db/schema";

const COLOR: Record<Channel, string> = {
  whatsapp: "text-whatsapp",
  messenger: "text-messenger",
  instagram: "text-instagram",
  web: "text-muted",
  simulator: "text-muted",
};

const SHAPE: Record<Channel, React.ReactNode> = {
  // Globo con auricular.
  whatsapp: (
    <>
      <path d="M3 21l1.7-4.6A8.5 8.5 0 1 1 8 19.5Z" />
      <path d="M9 9c0 3.3 2.7 6 6 6l1-1.5-2-1-1 1a5 5 0 0 1-2.5-2.5l1-1-1-2Z" />
    </>
  ),
  // Globo con rayo.
  messenger: (
    <>
      <path d="M12 3c-5 0-9 3.7-9 8.3 0 2.6 1.3 4.9 3.3 6.4V21l3-1.7c.9.2 1.8.4 2.7.4 5 0 9-3.7 9-8.4S17 3 12 3Z" />
      <path d="m7 14 3.5-4 3 2.5L17 9" />
    </>
  ),
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </>
  ),
  web: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18" />
    </>
  ),
  simulator: (
    <>
      <rect x="6" y="2" width="12" height="20" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
};

export function ChannelIcon({ channel }: { channel: Channel }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${COLOR[channel]}`}
    >
      {SHAPE[channel]}
    </svg>
  );
}

export function ChannelBadge({ channel }: { channel: Channel }) {
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <ChannelIcon channel={channel} />
      {CHANNEL_LABEL[channel]}
    </span>
  );
}
