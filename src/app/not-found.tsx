import { Suspense } from "react";
import { connection } from "next/server";
import { ButtonLink } from "@/components/ui";

export const metadata = { title: "Página no encontrada" };

// El título de la pestaña lleva el nombre del negocio, que se lee en cada petición
// (generateMetadata de app/layout.tsx). Este marcador permite que el resto de la página se
// prerenderice mientras el título llega después.
async function RequestMarker() {
  await connection();
  return null;
}

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-sm font-medium text-muted">Error 404</p>
      <h1 className="text-2xl font-semibold tracking-tight">No encontramos esta página</h1>
      <p className="max-w-sm text-sm text-muted">Puede que el enlace esté mal escrito o que la página ya no exista.</p>
      <ButtonLink href="/">Volver al inicio</ButtonLink>
      <Suspense>
        <RequestMarker />
      </Suspense>
    </main>
  );
}
