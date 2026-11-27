import { connection } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

/** Estado básico de la instancia. La pantalla "Estado del sistema" lo amplía. */
export async function GET() {
  await connection(); // siempre en tiempo de petición, nunca prerenderizado
  try {
    await getDb().execute(sql`select 1`);
    return Response.json({ ok: true, db: "ok" });
  } catch (error) {
    // La ruta es pública: el detalle (host, usuario…) va solo al registro del servidor.
    console.error("[health] sin base de datos:", error instanceof Error ? error.message : error);
    return Response.json({ ok: false, db: "error" }, { status: 503 });
  }
}
