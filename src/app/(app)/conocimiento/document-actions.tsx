/** Activar, desactivar o quitar un documento o tabla. */
import { Badge } from "@/components/ui";
import { deleteDocumentAction, toggleDocumentAction } from "./actions";

export function DocumentActions({ id, active }: { id: string; active: boolean }) {
  return (
    <div className="flex shrink-0 items-center gap-3 text-sm">
      <Badge tone={active ? "green" : "neutral"}>{active ? "El agente lo usa" : "Desactivado"}</Badge>
      <form action={toggleDocumentAction}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="text-brand-ink hover:underline">{active ? "Desactivar" : "Activar"}</button>
      </form>
      <form action={deleteDocumentAction}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="text-red-600 hover:underline">Quitar</button>
      </form>
    </div>
  );
}
