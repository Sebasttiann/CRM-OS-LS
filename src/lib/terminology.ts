/** Vocabulario del nicho (paciente/cliente, cita/consulta…) con valores por defecto. */
export type Terminology = {
  contact: string;
  contacts: string;
  appointment: string;
  professional: string;
  service: string;
};

const DEFAULT: Terminology = {
  contact: "Cliente",
  contacts: "Clientes",
  appointment: "Cita",
  professional: "Profesional",
  service: "Servicio",
};

export function terminologyOf(nichePack: Record<string, unknown> | null | undefined): Terminology {
  const t = (nichePack?.terminology ?? {}) as Partial<Terminology>;
  return { ...DEFAULT, ...t };
}
