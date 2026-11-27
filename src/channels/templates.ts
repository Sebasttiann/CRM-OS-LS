/**
 * Plantillas de WhatsApp aprobadas por Meta: la única forma de escribir cuando la ventana de 24 h
 * está cerrada. Lo usan el servidor y la bandeja (sin dependencias de servidor).
 */

export type TemplateInfo = {
  name: string;
  language: string;
  category: string;
  header?: string;
  body: string;
  footer?: string;
  /** Variables del cuerpo, en orden: "1", "2"… o nombres como "nombre". */
  variables: string[];
  /** Si el CRM no puede enviarla, el motivo. */
  unsupported?: string;
};

const VARIABLE = /\{\{\s*(\w+)\s*\}\}/g;

export function variablesOf(text: string): string[] {
  const names = [...new Set([...text.matchAll(VARIABLE)].map((m) => m[1]))];
  return names.every((n) => /^\d+$/.test(n)) ? names.sort((a, b) => Number(a) - Number(b)) : names;
}

/** Sustituye las variables; las que no tengan valor se dejan a la vista. */
export function fillTemplate(text: string, values: Record<string, string>): string {
  return text.replace(VARIABLE, (match, name: string) => values[name]?.trim() || match);
}

/** Convierte la respuesta del proveedor (formato de Meta) y deja solo las aprobadas. */
export function parseTemplates(raw: unknown): TemplateInfo[] {
  if (!Array.isArray(raw)) return [];
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return raw.flatMap((item): TemplateInfo[] => {
    const t = (item ?? {}) as Record<string, unknown>;
    if (t.status !== "APPROVED" || !str(t.name) || !str(t.language)) return [];
    const components = (Array.isArray(t.components) ? t.components : []) as Record<string, unknown>[];
    const part = (type: string) => components.find((c) => str(c?.type).toUpperCase() === type);
    const body = str(part("BODY")?.text);
    if (!body) return [];

    const header = part("HEADER");
    const format = str(header?.format).toUpperCase();
    const buttons = (part("BUTTONS")?.buttons ?? []) as Record<string, unknown>[];
    let unsupported: string | undefined;
    if (str(t.category) === "AUTHENTICATION") unsupported = "Es de autenticación (códigos).";
    else if (header && format && format !== "TEXT") unsupported = "Lleva imagen, video, documento o ubicación en el encabezado.";
    else if (variablesOf(str(header?.text)).length) unsupported = "Tiene variables en el encabezado.";
    else if (part("CAROUSEL") || buttons.some((b) => variablesOf(str(b?.url)).length || ["COPY_CODE", "FLOW", "OTP"].includes(str(b?.type).toUpperCase()))) {
      unsupported = "Sus botones necesitan datos al enviar.";
    }

    return [
      {
        name: str(t.name),
        language: str(t.language),
        category: str(t.category),
        header: str(header?.text) || undefined,
        body,
        footer: str(part("FOOTER")?.text) || undefined,
        variables: variablesOf(body),
        unsupported,
      },
    ];
  });
}
