"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Button, FormMessage } from "@/components/form";
import { MAX_LOGO_CHARS } from "@/lib/logo";
import { saveLogoAction } from "./actions";

/** Lados a los que se prueba reducir la imagen, de mayor a menor, hasta que pese lo permitido. */
const SIZES = [192, 128, 96];
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Reduce la imagen en el navegador, sin deformarla y conservando la transparencia. */
async function shrink(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  let result = "";
  for (const size of SIZES) {
    const scale = Math.min(1, size / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d")!;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // Si el navegador no sabe generar WebP, devuelve PNG, que pesa más.
    result = canvas.toDataURL("image/webp", 0.92);
    if (result.length <= MAX_LOGO_CHARS) break;
  }
  image.close();
  return result;
}

export function LogoForm({ logo, initial }: { logo: string | null; initial: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ error?: string; ok?: string }>({});
  const [pending, startTransition] = useTransition();

  function save(value: string | null) {
    startTransition(async () => {
      try {
        const result = await saveLogoAction(value);
        setMessage(result.ok ? { ok: value ? "Logo guardado." : "Logo quitado." } : { error: result.error });
      } catch {
        setMessage({ error: "No se pudo guardar. Inténtalo de nuevo." });
      }
    });
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setMessage({});
    if (!TYPES.includes(file.type)) return setMessage({ error: "Usa una imagen PNG, JPG, WebP o GIF." });
    if (file.size > MAX_FILE_BYTES) return setMessage({ error: "La imagen supera los 5 MB." });
    let value: string;
    try {
      value = await shrink(file);
    } catch {
      return setMessage({ error: "No se pudo leer la imagen. Prueba con otro archivo." });
    }
    save(value);
  }

  return (
    <section className="max-w-xl space-y-3">
      <h2 className="text-lg font-semibold">Logo</h2>
      <div className="flex flex-wrap items-center gap-4">
        <BrandMark logo={logo} initial={initial} className="size-16 text-2xl ring-1 ring-line" />
        <div className="flex flex-wrap gap-2">
          <Button type="button" busy={pending} onClick={() => input.current?.click()}>
            {pending ? "Guardando…" : logo ? "Cambiar logo" : "Subir logo"}
          </Button>
          {logo ? (
            <Button type="button" variant="secondary" busy={pending} onClick={() => save(null)}>
              Quitar
            </Button>
          ) : null}
        </div>
        <input ref={input} type="file" accept={TYPES.join(",")} onChange={onPick} hidden aria-label="Archivo del logo" />
      </div>
      <p className="text-xs text-muted">PNG, JPG, WebP o GIF de hasta 5 MB. Se ve mejor si es cuadrado; se muestra sobre fondo blanco.</p>
      <FormMessage {...message} />
    </section>
  );
}
