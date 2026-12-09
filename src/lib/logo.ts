/**
 * Logo del negocio. Se guarda ya reducido, como "data URL", en `business_settings.logo_url`: el CRM
 * no usa almacenamiento de archivos. Como esa fila se lee a menudo, el tamaño está muy limitado.
 * No se admite SVG (puede llevar código).
 */
export const MAX_LOGO_CHARS = 150_000;

const SIGNATURES: Record<string, (bytes: Buffer) => boolean> = {
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
};

/** Comprueba (en el servidor) que sea de verdad una imagen PNG, JPG o WebP pequeña. */
export function isValidLogo(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_LOGO_CHARS) return false;
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  return Boolean(match) && SIGNATURES[match![1]](Buffer.from(match![2], "base64"));
}
