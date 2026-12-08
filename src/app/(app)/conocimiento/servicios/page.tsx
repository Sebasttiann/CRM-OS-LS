import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { services } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { getBusiness } from "@/scheduling/availability";
import { ServiceForm } from "./service-form";

export const metadata = { title: "Servicios · Base de conocimiento · CRM Opensource" };
// Página de panel: depende de la sesión, bloquea en el servidor.
export const instant = false;

export default async function ServicesPage() {
  await connection();
  await requireAdmin();
  const db = getDb();
  const business = await getBusiness(db);
  const rows = await db.select().from(services).orderBy(asc(services.position), asc(services.name));

  return (
    <div className="max-w-3xl space-y-6">
      <p className="text-sm text-muted">
        La duración define cuánto ocupa cada cita. El margen es el tiempo libre que queda después (limpieza, preparar la sala).
        Desactivar un servicio no borra sus citas.
      </p>
      <div className="space-y-3">
        {rows.map((s) => (
          <ServiceForm key={s.id} service={s} currency={business.currency} />
        ))}
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium text-brand-ink">+ Nuevo servicio</summary>
        <div className="mt-3">
          <ServiceForm currency={business.currency} />
        </div>
      </details>
    </div>
  );
}
