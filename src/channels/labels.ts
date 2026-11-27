import type { Channel } from "@/db/schema";

/** Nombre visible de cada canal. */
export const CHANNEL_LABEL: Record<Channel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
  web: "Web",
  simulator: "Simulador",
};
