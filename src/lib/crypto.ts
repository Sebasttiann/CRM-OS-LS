/**
 * Cifrado de credenciales guardadas en la base (claves de IA, de WhatsApp…).
 * AES-256-GCM con una clave derivada de ENCRYPTION_KEY. Solo servidor.
 * Formato: v1:<iv>:<tag>:<datos>, todo en base64url.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export class CryptoError extends Error {}

function key(): Buffer {
  const secret = process.env.ENCRYPTION_KEY?.trim();
  if (!secret || secret.length < 16) {
    throw new CryptoError("Falta ENCRYPTION_KEY (32+ caracteres aleatorios) para guardar credenciales cifradas.");
  }
  return createHash("sha256").update(secret).digest();
}

export function canEncrypt(): boolean {
  const secret = process.env.ENCRYPTION_KEY?.trim();
  return Boolean(secret && secret.length >= 16);
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(":");
}

export function decrypt(payload: string): string {
  const [version, iv, tag, data] = payload.split(":");
  if (version !== "v1" || !iv || !tag || !data) throw new CryptoError("Credencial cifrada con formato no válido.");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new CryptoError("No se pudo descifrar la credencial (¿cambió ENCRYPTION_KEY?). Vuelve a guardarla.");
  }
}

/** Para mostrar en pantalla sin revelar la clave: "sk-or-…a1b2". */
export function maskSecret(secret: string): string {
  if (secret.length <= 8) return "••••";
  return `${secret.slice(0, 5)}…${secret.slice(-4)}`;
}
