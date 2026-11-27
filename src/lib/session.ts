/**
 * Capa de acceso a la sesión (Data Access Layer). TODA página o acción protegida debe
 * pasar por aquí: no confíes en que "la página ya estaba protegida".
 * Solo servidor. Lee cookies, así que debe usarse dentro de <Suspense>.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { staff, type STAFF_ROLES } from "@/db/schema";
import { getAuth } from "./auth";

export type CurrentStaff = {
  userId: string;
  staffId: string;
  email: string;
  name: string;
  role: (typeof STAFF_ROLES)[number];
};

/** Devuelve al usuario activo o `null` (sin redirigir). */
export async function getCurrentStaff(): Promise<CurrentStaff | null> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;

  const [member] = await getDb()
    .select()
    .from(staff)
    .where(eq(staff.authUserId, session.user.id))
    .limit(1);
  if (!member || !member.active) return null;

  return {
    userId: session.user.id,
    staffId: member.id,
    email: session.user.email,
    name: member.fullName,
    role: member.role,
  };
}

export async function requireStaff(): Promise<CurrentStaff> {
  const current = await getCurrentStaff();
  if (!current) redirect("/login");
  return current;
}

export async function requireAdmin(): Promise<CurrentStaff> {
  const current = await requireStaff();
  if (current.role !== "admin") redirect("/");
  return current;
}
