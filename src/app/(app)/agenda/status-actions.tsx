"use client";

import { useActionState } from "react";
import type { AppointmentStatus } from "@/db/schema";
import { buttonClass } from "@/components/ui";
import { changeStatusAction } from "./actions";

const ACTIONS: Record<AppointmentStatus, { status: AppointmentStatus; label: string }[]> = {
  scheduled: [
    { status: "confirmed", label: "Confirmar" },
    { status: "completed", label: "Atendida" },
    { status: "no_show", label: "No asistió" },
    { status: "cancelled", label: "Cancelar" },
  ],
  confirmed: [
    { status: "completed", label: "Atendida" },
    { status: "no_show", label: "No asistió" },
    { status: "cancelled", label: "Cancelar" },
  ],
  completed: [{ status: "scheduled", label: "Deshacer" }],
  no_show: [{ status: "scheduled", label: "Deshacer" }],
  cancelled: [],
};

export function StatusActions({ id, status }: { id: string; status: AppointmentStatus }) {
  const [state, action, pending] = useActionState(changeStatusAction, {});
  const options = ACTIONS[status];
  if (options.length === 0) return null;

  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="id" value={id} />
      {options.map((o) => (
        <button
          key={o.status}
          type="submit"
          name="status"
          value={o.status}
          disabled={pending}
          onClick={(e) => {
            if (o.status === "cancelled" && !confirm("¿Cancelar esta cita? El horario quedará libre.")) {
              e.preventDefault();
            }
          }}
          className={buttonClass({ variant: o.status === "cancelled" ? "danger" : "secondary", size: "sm" })}
        >
          {o.label}
        </button>
      ))}
      {state.error ? <span className="w-full text-xs text-red-600">{state.error}</span> : null}
    </form>
  );
}
