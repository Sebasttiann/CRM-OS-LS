/**
 * Recuperar el acceso con un código puesto en el hosting (variable `RECOVERY_CODE`), sin servicios
 * de correo. Quien puede escribir esa variable ya controla la instalación.
 *
 * - Sin la variable (lo normal) no se puede cambiar ninguna contraseña por aquí.
 * - Cada código sirve una sola vez, aunque la variable se quede puesta.
 * - Hay un máximo de intentos cada 15 minutos.
 * - Solo cambia la contraseña de una cuenta que ya existe: nunca registra a nadie.
 * - El código no se guarda ni se escribe en logs (solo su huella SHA-256, para saber que ya se usó).
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { authSession, authUser, authVerification } from "@/db/schema";
import type { createAuth } from "./auth";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./password-policy";

export const MIN_RECOVERY_CODE_LENGTH = 20;
export const MAX_RECOVERY_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 15 * 60_000;
const ATTEMPTS_ID = "recovery-attempts";

export type RecoveryStatus = "off" | "short" | "used" | "ready";
export type RecoveryResult = { ok: true } | { ok: false; error: string };
type Env = Record<string, string | undefined>;

const sha256 = (value: string) => createHash("sha256").update(value).digest();
const usedId = (code: string) => `recovery-used:${sha256(code).toString("hex")}`;

export async function recoveryStatus(db: Db, env: Env = process.env): Promise<RecoveryStatus> {
  const code = env.RECOVERY_CODE?.trim();
  if (!code) return "off";
  if (code.length < MIN_RECOVERY_CODE_LENGTH) return "short";
  const [used] = await db
    .select({ id: authVerification.id })
    .from(authVerification)
    .where(eq(authVerification.id, usedId(code)));
  return used ? "used" : "ready";
}

/** Suma un intento (de forma atómica) y devuelve cuántos van en la ventana actual. */
async function countAttempt(db: Db, now: Date): Promise<number> {
  const expired = sql`${authVerification.expiresAt} < ${now.toISOString()}::timestamptz`;
  const until = new Date(now.getTime() + ATTEMPT_WINDOW_MS);
  const [row] = await db
    .insert(authVerification)
    .values({ id: ATTEMPTS_ID, identifier: ATTEMPTS_ID, value: "1", expiresAt: until })
    .onConflictDoUpdate({
      target: authVerification.id,
      set: {
        value: sql`case when ${expired} then '1' else (${authVerification.value}::int + 1)::text end`,
        expiresAt: sql`case when ${expired} then ${until.toISOString()}::timestamptz else ${authVerification.expiresAt} end`,
      },
    })
    .returning({ value: authVerification.value });
  return Number(row.value);
}

const fail = (error: string): RecoveryResult => ({ ok: false, error });
const UNAVAILABLE: Record<Exclude<RecoveryStatus, "ready">, string> = {
  off: "La recuperación no está activada en este servidor.",
  short: `El código del servidor es muy corto: debe tener al menos ${MIN_RECOVERY_CODE_LENGTH} caracteres.`,
  used: "Ese código ya se usó. Pon uno nuevo en el servidor.",
};

export async function recoverPassword(
  auth: ReturnType<typeof createAuth>,
  db: Db,
  input: { code: string; email: string; password: string },
  { env = process.env, now = new Date() }: { env?: Env; now?: Date } = {},
): Promise<RecoveryResult> {
  const status = await recoveryStatus(db, env);
  if (status !== "ready") return fail(UNAVAILABLE[status]);

  const { password } = input;
  if (password.length < MIN_PASSWORD_LENGTH) return fail(`La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  if (password.length > MAX_PASSWORD_LENGTH) return fail("La contraseña es demasiado larga.");

  // Se cuenta antes de comparar: así no se esquiva el límite enviando muchos a la vez.
  if ((await countAttempt(db, now)) > MAX_RECOVERY_ATTEMPTS) {
    return fail("Demasiados intentos. Espera 15 minutos y prueba de nuevo.");
  }
  const code = env.RECOVERY_CODE!.trim();
  if (!timingSafeEqual(sha256(input.code.trim()), sha256(code))) return fail("El código de recuperación no es correcto.");

  // Quien llega aquí tiene el código del servidor: se le puede decir que el correo no existe.
  const email = input.email.trim().toLowerCase();
  const [user] = await db.select({ id: authUser.id }).from(authUser).where(eq(authUser.email, email));
  if (!user) return fail("No hay ninguna cuenta con ese correo.");

  const ctx = await auth.$context;
  const hash = await ctx.password.hash(password);

  // El código se marca como usado antes de cambiar nada: dos envíos a la vez no pueden gastarlo dos veces.
  const claimed = await db
    .insert(authVerification)
    .values({ id: usedId(code), identifier: "recovery-used", value: "1", expiresAt: new Date("9999-01-01T00:00:00Z") })
    .onConflictDoNothing()
    .returning({ id: authVerification.id });
  if (!claimed.length) return fail(UNAVAILABLE.used);

  await ctx.internalAdapter.updatePassword(user.id, hash);
  await db.delete(authSession).where(eq(authSession.userId, user.id));
  await db.delete(authVerification).where(eq(authVerification.id, ATTEMPTS_ID));
  return { ok: true };
}
