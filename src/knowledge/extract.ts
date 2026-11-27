/**
 * Convierte un archivo subido en texto simple (PDF, Word, TXT) o en filas (Excel, CSV).
 * El archivo original no se guarda: solo lo que el agente puede leer.
 */

export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_CONTENT_CHARS = 200_000;
export const MAX_TABLE_ROWS = 2000;
export const MAX_TABLE_COLUMNS = 30;

export const DOCUMENT_EXTENSIONS = [".pdf", ".docx", ".txt", ".md"];
export const TABLE_EXTENSIONS = [".xlsx", ".csv"];

export class ExtractError extends Error {}

export const extensionOf = (name: string) => (/\.[a-z0-9]+$/i.exec(name)?.[0] ?? "").toLowerCase();

/** UTF-8 y, si no lo es (CSV de Excel en español), Windows-1252. */
function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function cleanText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function checkSize(bytes: Uint8Array) {
  if (!bytes.byteLength) throw new ExtractError("El archivo está vacío.");
  if (bytes.byteLength > MAX_FILE_BYTES) throw new ExtractError("El archivo supera el máximo de 4 MB.");
}

export async function extractDocument(name: string, bytes: Uint8Array): Promise<string> {
  checkSize(bytes);
  const ext = extensionOf(name);
  if (!DOCUMENT_EXTENSIONS.includes(ext)) throw new ExtractError("Usa un archivo PDF, Word (.docx) o TXT.");

  let text: string;
  try {
    if (ext === ".pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      // La librería se queda con el búfer: se le pasa una copia.
      const result = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false });
      text = result.text.join("\n\n");
    } else if (ext === ".docx") {
      const mammoth = await import("mammoth");
      text = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
    } else {
      text = decodeText(bytes);
    }
  } catch {
    throw new ExtractError("No se pudo leer el archivo. Puede estar dañado o protegido con contraseña.");
  }

  const clean = cleanText(text);
  if (!clean) throw new ExtractError("No se encontró texto. Si es un PDF escaneado (una foto), escribe la información como texto.");
  if (clean.length > MAX_CONTENT_CHARS) throw new ExtractError("El documento es demasiado largo. Divídelo en partes más pequeñas.");
  return clean;
}

/** CSV con comillas; detecta si separa con coma, punto y coma o tabulación. */
export function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.indexOf("\n") + 1 || text.length);
  const separator = [";", "\t", ","].map((s) => [s, firstLine.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const cellText = (value: unknown) =>
  value === null || value === undefined ? "" : value instanceof Date ? value.toISOString().slice(0, 10) : String(value).replace(/\s+/g, " ").trim();

function tidy(rows: unknown[][]): string[][] {
  const clean = rows.map((r) => r.map(cellText)).filter((r) => r.some(Boolean));
  if (clean.length < 2) throw new ExtractError("La tabla necesita una fila de títulos y al menos una fila de datos.");
  if (clean.length - 1 > MAX_TABLE_ROWS) throw new ExtractError(`La tabla tiene más de ${MAX_TABLE_ROWS} filas.`);
  const width = Math.max(...clean.map((r) => r.reduce((last, v, i) => (v ? i + 1 : last), 0)));
  if (width > MAX_TABLE_COLUMNS) throw new ExtractError(`La tabla tiene más de ${MAX_TABLE_COLUMNS} columnas.`);
  return clean.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
}

/** Devuelve una tabla por hoja; la primera fila de cada una son los títulos. */
export async function extractTables(name: string, bytes: Uint8Array): Promise<{ sheet: string; rows: string[][] }[]> {
  checkSize(bytes);
  const ext = extensionOf(name);
  if (!TABLE_EXTENSIONS.includes(ext)) throw new ExtractError("Usa un archivo Excel (.xlsx) o CSV.");
  if (ext === ".csv") return [{ sheet: "", rows: tidy(parseCsv(decodeText(bytes).replace(/^﻿/, ""))) }];

  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    const { default: readXlsxFile } = await import("read-excel-file/node");
    sheets = await readXlsxFile(Buffer.from(bytes));
  } catch {
    throw new ExtractError("No se pudo leer el Excel. Guárdalo como .xlsx sin contraseña.");
  }
  const filled = sheets.filter((s) => s.data.some((r) => r.some((v) => cellText(v))));
  if (!filled.length) throw new ExtractError("El Excel está vacío.");
  return filled.slice(0, 10).map((s) => ({ sheet: filled.length > 1 ? s.sheet : "", rows: tidy(s.data) }));
}

/** Cada fila como "Título: valor", para que se entienda aunque se lea suelta. */
export function tableToText(rows: string[][]): string {
  const [header, ...body] = rows;
  const text = body.map((r) => r.map((v, i) => (v ? `${header[i] || `Columna ${i + 1}`}: ${v}` : "")).filter(Boolean).join(" | ")).join("\n");
  if (text.length > MAX_CONTENT_CHARS) throw new ExtractError("La tabla es demasiado grande. Divídela en partes más pequeñas.");
  return text;
}
