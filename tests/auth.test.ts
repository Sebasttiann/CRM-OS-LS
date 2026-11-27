import { beforeEach, describe, expect, it } from "vitest";
import { count, eq } from "drizzle-orm";
import { createAuth } from "../src/lib/auth";
import { authAccount, authUser, staff } from "../src/db/schema";
import { createTestDb } from "./helpers";

const PASSWORD = "una-clave-larga-123";

async function setup() {
  const { db } = await createTestDb();
  const auth = createAuth(db, { appUrl: "http://localhost:3000", secret: "x".repeat(40) });
  return { db, auth };
}

describe("autenticación: solo el primer usuario puede registrarse", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
  });

  it("el primer registro crea al administrador en `staff`", async () => {
    await ctx.auth.api.signUpEmail({
      body: { name: "Dra. Ana", email: "ana@clinica.test", password: PASSWORD },
    });
    const [member] = await ctx.db.select().from(staff);
    expect(member.role).toBe("admin");
    expect(member.fullName).toBe("Dra. Ana");
    expect(member.active).toBe(true);
  });

  it("un segundo registro se rechaza y no deja rastro", async () => {
    await ctx.auth.api.signUpEmail({
      body: { name: "Dra. Ana", email: "ana@clinica.test", password: PASSWORD },
    });
    await expect(
      ctx.auth.api.signUpEmail({
        body: { name: "Intruso", email: "intruso@example.test", password: PASSWORD },
      }),
    ).rejects.toThrow();

    const [{ users }] = await ctx.db.select({ users: count() }).from(authUser);
    const [{ members }] = await ctx.db.select({ members: count() }).from(staff);
    expect(users).toBe(1);
    expect(members).toBe(1);
  });

  it("rechaza contraseñas de menos de 10 caracteres", async () => {
    await expect(
      ctx.auth.api.signUpEmail({
        body: { name: "Ana", email: "ana@clinica.test", password: "corta123" },
      }),
    ).rejects.toThrow();
    const [{ users }] = await ctx.db.select({ users: count() }).from(authUser);
    expect(users).toBe(0);
  });

  it("inicia sesión con la contraseña correcta y rechaza la incorrecta", async () => {
    await ctx.auth.api.signUpEmail({
      body: { name: "Ana", email: "ana@clinica.test", password: PASSWORD },
    });
    const ok = await ctx.auth.api.signInEmail({
      body: { email: "ana@clinica.test", password: PASSWORD },
    });
    expect(ok.user.email).toBe("ana@clinica.test");

    await expect(
      ctx.auth.api.signInEmail({ body: { email: "ana@clinica.test", password: "incorrecta-123" } }),
    ).rejects.toThrow();
  });

  it("la contraseña no se guarda en texto plano", async () => {
    await ctx.auth.api.signUpEmail({
      body: { name: "Ana", email: "ana@clinica.test", password: PASSWORD },
    });
    const [row] = await ctx.db.select({ stored: authAccount.password }).from(authAccount);
    const stored = row.stored;
    expect(stored).toBeTruthy();
    expect(stored).not.toContain(PASSWORD);
  });

  it("restablecer la contraseña (script admin:reset-password) permite entrar con la nueva", async () => {
    const { user } = await ctx.auth.api.signUpEmail({
      body: { name: "Ana", email: "ana@clinica.test", password: PASSWORD },
    });
    const authCtx = await ctx.auth.$context;
    await authCtx.internalAdapter.updatePassword(user.id, await authCtx.password.hash("temporal-nueva-456"));

    await expect(
      ctx.auth.api.signInEmail({ body: { email: "ana@clinica.test", password: PASSWORD } }),
    ).rejects.toThrow();
    const ok = await ctx.auth.api.signInEmail({
      body: { email: "ana@clinica.test", password: "temporal-nueva-456" },
    });
    expect(ok.user.id).toBe(user.id);
  });

  it("borrar el usuario borra su ficha de staff", async () => {
    await ctx.auth.api.signUpEmail({
      body: { name: "Ana", email: "ana@clinica.test", password: PASSWORD },
    });
    await ctx.db.delete(authUser).where(eq(authUser.email, "ana@clinica.test"));
    const [{ members }] = await ctx.db.select({ members: count() }).from(staff);
    expect(members).toBe(0);
  });
});

describe("orígenes de confianza (error «Invalid origin»)", () => {
  // better-auth desactiva la comprobación de origen cuando corre bajo pruebas, así que se verifica
  // la lista que la app le entrega (es lo que decide si un origen se acepta en producción).
  async function originsFor(extraOrigins?: string[], localMode = false) {
    const { db } = await createTestDb();
    const auth = createAuth(db, { appUrl: "https://crm-servicios-orcin.vercel.app", secret: "x".repeat(40), extraOrigins, localMode });
    return auth.options.trustedOrigins as string[];
  }

  it("acepta la dirección configurada y ninguna otra", async () => {
    expect(await originsFor()).toEqual(["https://crm-servicios-orcin.vercel.app"]);
  });

  it("acepta además las direcciones propias del proyecto que se declaren, sin duplicados", async () => {
    const origins = await originsFor(["https://crm-servicios-git-main-x.vercel.app", "https://crm-servicios-orcin.vercel.app"]);
    expect(origins).toEqual(["https://crm-servicios-orcin.vercel.app", "https://crm-servicios-git-main-x.vercel.app"]);
  });

  it("nunca acepta comodines", async () => {
    expect((await originsFor(["https://a.vercel.app"])).some((o) => o.includes("*"))).toBe(false);
  });
});
