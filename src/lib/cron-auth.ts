import { timingSafeEqual } from "node:crypto";

/** Autoriza llamadas del cron: `Authorization: Bearer <CRON_SECRET>` (así llama Vercel Cron). */
export function isCronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
