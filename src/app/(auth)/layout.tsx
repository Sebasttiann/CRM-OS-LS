import type { CSSProperties } from "react";
import { BrandMark } from "@/components/brand-mark";
import { getPublicBrand } from "@/lib/brand";
import { brandStyle } from "@/lib/color";

/**
 * Login, recuperación e instalación: siempre en oscuro, con la marca del negocio.
 * Tarjeta partida: a la izquierda un panel con degradado del color de marca, el logo y la
 * bienvenida; a la derecha el formulario. En móvil se apila.
 */
// La marca se lee en cada petición (ver src/lib/brand.ts): la página espera a tenerla.
export const instant = false;

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  const brand = await getPublicBrand();
  const initial = brand.name.trim().charAt(0).toUpperCase() || "C";
  const tagline = brand.configured
    ? "Agenda, conversaciones y tu asistente con IA en un solo lugar."
    : "Configura tu CRM en dos pasos y empieza a recibir citas.";

  return (
    <div
      data-theme="dark"
      style={brandStyle(brand.brandColor)}
      className="relative isolate flex min-h-screen flex-1 items-center justify-center overflow-hidden bg-[#05060a] px-4 py-10 text-foreground"
    >
      {/* Resplandor del color de marca detrás de la tarjeta */}
      <div
        aria-hidden="true"
        className="auth-glow pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            "radial-gradient(60% 45% at 50% -5%, color-mix(in srgb, var(--brand) 70%, transparent), transparent 70%), radial-gradient(45% 40% at 50% 110%, color-mix(in srgb, var(--brand) 45%, transparent), transparent 70%)",
        }}
      />

      <div className="animate-enter grid w-full max-w-4xl overflow-hidden rounded-[28px] border border-white/10 bg-[#0b0c11]/90 p-2 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8)] backdrop-blur-xl md:grid-cols-[1.05fr_1fr]">
        <section
          className="auth-panel relative flex flex-col items-center justify-center overflow-hidden rounded-[22px] px-8 py-10 text-center ring-1 ring-white/10 md:min-h-[520px] md:py-16"
          style={
            {
              background:
                "radial-gradient(90% 70% at 50% 115%, color-mix(in srgb, var(--brand) 90%, white 8%), transparent 70%), radial-gradient(70% 60% at 50% -10%, color-mix(in srgb, var(--brand) 55%, transparent), transparent 70%), #070912",
            } as CSSProperties
          }
        >
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(255_255_255/0.06),transparent_40%)]" aria-hidden="true" />
          <div className="relative flex items-center gap-2.5">
            <BrandMark logo={brand.logo} initial={initial} className="size-10 text-base shadow-soft" />
            <span className="text-lg font-semibold text-white">{brand.name}</span>
          </div>
          <h1 className="relative mt-6 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Bienvenido a {brand.name}
          </h1>
          <p className="relative mt-3 max-w-xs text-sm text-white/75">{tagline}</p>
        </section>

        <section className="flex flex-col justify-center px-6 py-8 sm:px-10 md:py-12">{children}</section>
      </div>
    </div>
  );
}
