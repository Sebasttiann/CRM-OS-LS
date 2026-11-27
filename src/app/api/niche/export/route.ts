/** Descarga el paquete de nicho activo como JSON (para editarlo, compartirlo o versionarlo). */
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getActiveNichePack } from "@/niche/apply";
import { getCurrentStaff } from "@/lib/session";

export async function GET() {
  await connection(); // depende de la sesión: nunca se genera al compilar
  const me = await getCurrentStaff();
  if (!me || me.role !== "admin") return Response.json({ error: "No autorizado" }, { status: 401 });
  const pack = await getActiveNichePack(getDb());
  if (!pack) return Response.json({ error: "No hay un nicho activo" }, { status: 404 });
  return new Response(JSON.stringify(pack, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="nicho-${pack.key}.json"`,
    },
  });
}
