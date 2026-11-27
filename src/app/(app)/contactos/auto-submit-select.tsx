"use client";

import type { ComponentProps } from "react";

/** <select> que envía su formulario al cambiar (filtros sin botón). */
export function AutoSubmitSelect(props: ComponentProps<"select">) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
