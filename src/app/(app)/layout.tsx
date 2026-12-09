import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { appointments, contacts, services } from "@/db/schema";
import { BrandMark } from "@/components/brand-mark";
import { Icon, MobileNav, PageTransition, Sidebar, type NavLink, type NextAppointment } from "@/components/app-nav";
import { totalUnread } from "@/crm/inbox";
import { brandStyle } from "@/lib/color";
import { formatDateTime } from "@/lib/format";
import { getInstallState } from "@/lib/install-state";
import { getNicheContext } from "@/lib/niche-context";
import { PRODUCT_NAME } from "@/lib/brand";
import { requireStaff } from "@/lib/session";
import { ACTIVE_STATUSES } from "@/scheduling/availability";
import { LogoutButton } from "./logout-button";

// El panel depende siempre de la sesión: bloquea en el servidor y no se valida como "instantáneo".
export const instant = false;

/** Todo lo que está dentro exige instalación terminada y sesión iniciada. */
async function Shell({ children }: { children: ReactNode }) {
  await connection();
  const state = await getInstallState();
  if (!state.hasAdmin || !state.setupDone) redirect("/setup");
  const me = await requireStaff();
  const db = getDb();
  const [unread, { business, words }, [upcoming]] = await Promise.all([
    totalUnread(db),
    getNicheContext(db),
    db
      .select({ startsAt: appointments.startsAt, contactId: contacts.id, contactName: contacts.fullName, service: services.name })
      .from(appointments)
      .innerJoin(contacts, eq(contacts.id, appointments.contactId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(and(inArray(appointments.status, [...ACTIVE_STATUSES]), gt(appointments.startsAt, new Date())))
      .orderBy(asc(appointments.startsAt))
      .limit(1),
  ]);

  const main: NavLink[] = [
    { href: "/", label: "Inicio" },
    { href: "/agenda", label: "Agenda" },
    { href: "/bandeja", label: "Bandeja", badge: unread || undefined },
    { href: "/contactos", label: words.contacts },
    { href: "/pipeline", label: "Pipeline" },
  ];
  const tools: NavLink[] = [
    { href: "/simulador", label: "Simulador" },
    ...(me.role === "admin" ? [{ href: "/conocimiento", label: "Base de conocimiento" }, { href: "/settings", label: "Ajustes" }] : []),
    { href: "/status", label: "Estado" },
  ];
  const name = state.businessName ?? PRODUCT_NAME;
  const initial = name.trim().charAt(0).toUpperCase() || "C";
  const next: NextAppointment = upcoming
    ? {
        when: formatDateTime(upcoming.startsAt, business.timezone),
        title: upcoming.contactName ?? "Sin nombre",
        subtitle: upcoming.service,
        href: `/contactos/${upcoming.contactId}`,
      }
    : null;
  const meInitials = me.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="flex min-h-screen bg-canvas" style={brandStyle(state.brandColor)}>
      <a href="#contenido" className="sr-only z-[60] rounded-xl bg-brand px-4 py-2 text-brand-fg focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Saltar al contenido
      </a>
      <Sidebar business={{ name, initial, logo: state.logo }} main={main} tools={tools} next={next} />

      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur-md">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
            <Link href="/" className="flex min-w-0 items-center gap-2.5 lg:hidden">
              <BrandMark logo={state.logo} initial={initial} className="size-9 text-sm" />
              <strong className="truncate">{name}</strong>
            </Link>
            <div className="ml-auto flex items-center gap-2">
              <Link
                href="/bandeja"
                aria-label={unread ? `Bandeja: ${unread} mensajes sin leer` : "Bandeja"}
                className="press relative grid size-10 place-items-center rounded-full border border-line bg-surface text-muted shadow-soft hover:text-foreground"
              >
                <Icon name="bell" />
                {unread ? (
                  <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-brand px-1 text-center text-[11px] font-semibold leading-5 text-brand-fg ring-2 ring-canvas">{unread}</span>
                ) : null}
              </Link>
              <div className="flex items-center gap-2.5 rounded-full border border-line bg-surface py-1 pl-1 pr-3 shadow-soft">
                <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-foreground text-xs font-semibold text-canvas">{meInitials}</span>
                <span className="hidden max-w-40 truncate text-sm font-medium sm:inline">{me.name}</span>
                <LogoutButton />
              </div>
            </div>
          </div>
        </header>
        <main id="contenido" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-32 sm:px-6 lg:py-8 lg:pb-10">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
      <MobileNav primary={main.slice(0, 4)} more={[main[4], ...tools]} />
    </div>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Cargando…</p>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
