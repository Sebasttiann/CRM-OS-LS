import { connection } from "next/server";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "Bandeja · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

/** Sin conversación abierta: la lista vive en el layout; aquí solo el estado vacío (en móvil no se ve). */
export default async function InboxPage() {
  await connection();
  await requireStaff();
  return (
    <section className="hidden min-w-0 flex-1 flex-col items-center justify-center gap-2 p-8 text-center lg:flex">
      <p className="text-base font-medium">Elige una conversación</p>
      <p className="max-w-xs text-sm text-muted">Los mensajes de todos los canales aparecen a la izquierda y se actualizan solos.</p>
    </section>
  );
}
