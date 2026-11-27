/** Nombre y color de cada estado de cita (una sola fuente para agenda, ficha e inicio). */
import type { AppointmentStatus } from "@/db/schema";
import { Badge, type Tone } from "./ui";

export const APPOINTMENT_STATUS: Record<AppointmentStatus, { label: string; tone: Tone }> = {
  scheduled: { label: "Agendada", tone: "blue" },
  confirmed: { label: "Confirmada", tone: "green" },
  completed: { label: "Atendida", tone: "neutral" },
  no_show: { label: "No asistió", tone: "amber" },
  cancelled: { label: "Cancelada", tone: "red" },
};

/** Tarjeta de cita en la cuadrícula semanal: fondo suave y borde superior de color según el estado. */
export const APPOINTMENT_CARD: Record<AppointmentStatus, string> = {
  scheduled: "border-t-brand bg-brand/10 hover:bg-brand/15",
  confirmed: "border-t-green-500 bg-green-50 hover:bg-green-100 dark:bg-green-950/60 dark:hover:bg-green-950",
  completed: "border-t-line bg-surface-2 text-muted hover:bg-surface-2",
  no_show: "border-t-amber-500 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-950",
  cancelled: "border-t-red-400 bg-surface text-muted line-through hover:bg-surface-2",
};

export function AppointmentBadge({ status }: { status: AppointmentStatus }) {
  const s = APPOINTMENT_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
