"use server";

import { getDb } from "@/db/client";
import { getAuth } from "@/lib/auth";
import type { FormState } from "@/lib/form-state";
import { recoverPassword } from "@/lib/recovery";

/**
 * Pública a propósito (quien la usa no puede iniciar sesión). La protección es el código del
 * servidor, que se comprueba dentro de `recoverPassword`.
 */
export async function recoverPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const field = (name: string) => String(formData.get(name) ?? "");
  if (field("password") !== field("confirm")) return { error: "Las contraseñas no coinciden." };
  try {
    const result = await recoverPassword(getAuth(), getDb(), {
      code: field("code"),
      email: field("email"),
      password: field("password"),
    });
    return result.ok ? { ok: true } : { error: result.error };
  } catch (err) {
    console.error("[recuperar] fallo:", err instanceof Error ? err.name : "desconocido");
    return { error: "No se pudo cambiar la contraseña. Inténtalo de nuevo con un código nuevo." };
  }
}
