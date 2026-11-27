"use client";

import { useRouter } from "next/navigation";
import { inputClass } from "@/components/form";

/**
 * Elegir el cliente simulado. Es "controlado": siempre muestra el cliente de la URL, así no
 * necesita `key` (con la actualización automática, un `key` en la página duplicaba el selector).
 */
export function ContactPicker({ selectedId, people }: { selectedId: string; people: { id: string; label: string }[] }) {
  const router = useRouter();
  return (
    <select
      value={selectedId}
      onChange={(e) => router.push(e.target.value === "new" ? "/simulador" : `/simulador?contacto=${e.target.value}`)}
      className={inputClass}
      aria-label="Cliente simulado"
    >
      <option value="new">+ Cliente de prueba nuevo</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>{p.label}</option>
      ))}
    </select>
  );
}
