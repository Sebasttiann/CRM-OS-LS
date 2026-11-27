/**
 * URL pública de la app, sin barra final.
 *
 * Orden: APP_URL → dominio de producción que Vercel inyecta solo (VERCEL_PROJECT_PRODUCTION_URL)
 * → http://localhost:3000. Así en Vercel funciona aunque olvides definir APP_URL.
 */
export function appUrl(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}

/**
 * Direcciones que Vercel asigna al propio proyecto (producción, rama y cada deploy). Se aceptan como
 * orígenes válidos del inicio de sesión: así funciona sin importar con cuál de ellas se abra la app.
 * Fuera de Vercel devuelve una lista vacía.
 */
export function vercelOrigins(env: Record<string, string | undefined> = process.env): string[] {
  const hosts = [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL];
  return hosts
    .map((h) => h?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, ""))
    .filter((h): h is string => Boolean(h))
    .map((h) => `https://${h}`);
}

/** ¿La URL es pública (no localhost)? Zernio y otros servicios no llegan a localhost. */
export function isPublicUrl(url: string): boolean {
  return !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(url);
}
