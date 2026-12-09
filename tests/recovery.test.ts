import { beforeEach, describe, expect, it } from "vitest";
import { count } from "drizzle-orm";
import { createAuth } from "../src/lib/auth";
import { authSession, authUser, authVerification } from "../src/db/schema";
import { MAX_RECOVERY_ATTEMPTS, recoverPassword, recoveryStatus } from "../src/lib/recovery";
import { createTestDb } from "./helpers";

const OLD = "una-clave-larga-123";
const NEW = "otra-clave-larga-456";
const EMAIL = "ana@clinica.test";
const CODE = "codigo-de-prueba-0123456789";
const env = { RECOVERY_CODE: CODE };

async function setup() {
  const { db } = await createTestDb();
  const auth = createAuth(db, { appUrl: "http://localhost:3000", secret: "x".repeat(40) });
  await auth.api.signUpEmail({ body: { name: "Ana", email: EMAIL, password: OLD } });
  return { db, auth };
}

describe("recuperar la contraseña con RECOVERY_CODE", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
  });

  const recover = (input: Partial<{ code: string; email: string; password: string }> = {}, options: { env?: Record<string, string>; now?: Date } = {}) =>
    recoverPassword(ctx.auth, ctx.db, { code: CODE, email: EMAIL, password: NEW, ...input }, { env, ...options });
  const signIn = (password: string) => ctx.auth.api.signInEmail({ body: { email: EMAIL, password } });

  it("cambia la contraseña y cierra las sesiones abiertas", async () => {
    expect(await recover({ email: "  ANA@clinica.test " })).toEqual({ ok: true });
    const [{ sessions }] = await ctx.db.select({ sessions: count() }).from(authSession);
    expect(sessions).toBe(0);
    await expect(signIn(OLD)).rejects.toThrow();
    expect((await signIn(NEW)).user.email).toBe(EMAIL);
  });

  it("está apagada sin la variable o con un código corto", async () => {
    expect(await recoveryStatus(ctx.db, {})).toBe("off");
    expect(await recoveryStatus(ctx.db, { RECOVERY_CODE: "123456" })).toBe("short");
    expect((await recover({ code: "" }, { env: {} })).ok).toBe(false);
    expect((await recover({ code: "123456" }, { env: { RECOVERY_CODE: "123456" } })).ok).toBe(false);
    expect((await signIn(OLD)).user.email).toBe(EMAIL);
  });

  it("rechaza un código incorrecto, un correo que no existe y una contraseña corta", async () => {
    expect((await recover({ code: "otro-codigo-0123456789-xyz" })).ok).toBe(false);
    expect((await recover({ email: "nadie@clinica.test" })).ok).toBe(false);
    expect((await recover({ password: "corta" })).ok).toBe(false);
    expect((await signIn(OLD)).user.email).toBe(EMAIL);
    // Nunca registra a nadie, y el código sigue disponible.
    const [{ users }] = await ctx.db.select({ users: count() }).from(authUser);
    expect(users).toBe(1);
    expect(await recoveryStatus(ctx.db, env)).toBe("ready");
  });

  it("cada código sirve una sola vez", async () => {
    expect((await recover()).ok).toBe(true);
    expect(await recoveryStatus(ctx.db, env)).toBe("used");
    expect((await recover({ password: "tercera-clave-789" })).ok).toBe(false);
    expect((await signIn(NEW)).user.email).toBe(EMAIL);
    // Un código nuevo vuelve a funcionar.
    const next = { RECOVERY_CODE: "segundo-codigo-0123456789" };
    expect((await recover({ code: next.RECOVERY_CODE }, { env: next })).ok).toBe(true);
  });

  it("dos envíos a la vez no gastan el código dos veces", async () => {
    const results = await Promise.all([recover(), recover({ password: "tercera-clave-789" })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("limita los intentos y los reinicia pasados 15 minutos", async () => {
    const now = new Date();
    for (let i = 0; i < MAX_RECOVERY_ATTEMPTS; i++) await recover({ code: "incorrecto" }, { now });
    expect(await recover({}, { now })).toMatchObject({ ok: false, error: expect.stringContaining("Demasiados intentos") });
    expect((await recover({}, { now: new Date(now.getTime() + 16 * 60_000) })).ok).toBe(true);
  });

  it("no guarda el código en la base", async () => {
    await recover();
    const rows = await ctx.db.select().from(authVerification);
    expect(JSON.stringify(rows)).not.toContain(CODE);
  });
});
