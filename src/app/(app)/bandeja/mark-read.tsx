"use client";

import { useEffect } from "react";
import { markReadAction } from "./actions";

/** Al abrir una conversación con mensajes sin leer, la marca como leída. */
export function MarkRead({ conversationId, unread }: { conversationId: string; unread: number }) {
  useEffect(() => {
    if (unread > 0) void markReadAction(conversationId);
  }, [conversationId, unread]);
  return null;
}
