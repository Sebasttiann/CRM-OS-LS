import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { getPublicBrand } from "@/lib/brand";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Título de cada pestaña: "Agenda · Nombre del negocio" (el nombre se cachea, ver src/lib/brand.ts). */
export async function generateMetadata(): Promise<Metadata> {
  const brand = await getPublicBrand();
  return {
    title: { template: `%s · ${brand.name}`, default: brand.name },
    description: "Agenda y agente de IA para negocios de servicios",
  };
}

/**
 * Fija el tema ANTES de pintar (sin parpadeo): lo elegido con el botón (localStorage) o, si no hay
 * elección, el del sistema, y sigue al sistema mientras no se haya elegido. Ver
 * node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md
 */
const THEME_SCRIPT = `(function(){try{var d=document.documentElement,s=localStorage.getItem("theme"),m=matchMedia("(prefers-color-scheme: dark)");d.dataset.theme=s==="light"||s==="dark"?s:(m.matches?"dark":"light");m.addEventListener("change",function(e){if(!localStorage.getItem("theme"))d.dataset.theme=e.matches?"dark":"light"})}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // El script de abajo fija data-theme antes de que React hidrate.
      suppressHydrationWarning
    >
      <head>
        {/* suppressHydrationWarning: algunas extensiones del navegador insertan su propio <script> en <head>
            antes de que React hidrate. Sin esto, el desajuste cuenta como error y en desarrollo Next
            recarga la página en bucle. */}
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
