import { beforeEach, describe, expect, it } from "vitest";
import { crc32 } from "node:zlib";
import { knowledgeDocuments } from "../src/db/schema";
import { extractDocument, extractTables, parseCsv, tableToText } from "../src/knowledge/extract";
import { chunkText, searchDocuments } from "../src/knowledge/search";
import type { Db } from "../src/db/client";
import { createTestDb } from "./helpers";

/** ZIP sin comprimir: lo justo para fabricar un .docx y un .xlsx de prueba. */
function zip(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, "utf8");
    const file = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(file.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(file.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, file, data);
    directory.push(central, file);
    offset += 30 + file.length + data.length;
  }
  const size = directory.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...directory, end]));
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006";
const rels = (entries: [string, string, string][]) =>
  `${XML}<Relationships xmlns="${PKG}/relationships">${entries.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
const types = (overrides: [string, string][]) =>
  `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${overrides.map(([part, type]) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join("")}</Types>`;

function docx(text: string) {
  return zip({
    "[Content_Types].xml": types([["/word/document.xml", "wordprocessingml.document.main"]]),
    "_rels/.rels": rels([["rId1", "officeDocument", "word/document.xml"]]),
    "word/document.xml": `${XML}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
  });
}

function xlsx(rows: string[][]) {
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const cells = rows
    .map((r, i) => `<row r="${i + 1}">${r.map((v, j) => `<c r="${"ABC"[j]}${i + 1}" t="inlineStr"><is><t>${v}</t></is></c>`).join("")}</row>`)
    .join("");
  return zip({
    "[Content_Types].xml": types([["/xl/workbook.xml", "spreadsheetml.sheet.main"], ["/xl/worksheets/sheet1.xml", "spreadsheetml.worksheet"]]),
    "_rels/.rels": rels([["rId1", "officeDocument", "xl/workbook.xml"]]),
    "xl/workbook.xml": `${XML}<workbook xmlns="${main}" xmlns:r="${REL}"><sheets><sheet name="Precios" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": rels([["rId1", "worksheet", "worksheets/sheet1.xml"]]),
    "xl/worksheets/sheet1.xml": `${XML}<worksheet xmlns="${main}"><sheetData>${cells}</sheetData></worksheet>`,
  });
}

function pdf(text: string) {
  const stream = `BT /F1 18 Tf 20 100 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array(Buffer.from(body, "latin1"));
}

const bytes = (text: string) => new TextEncoder().encode(text);

describe("leer archivos", () => {
  it("saca el texto de PDF, Word y TXT", async () => {
    expect(await extractDocument("a.pdf", pdf("Atendemos sabados"))).toContain("Atendemos sabados");
    expect(await extractDocument("a.docx", docx("Estacionamiento gratuito"))).toBe("Estacionamiento gratuito");
    expect(await extractDocument("a.txt", bytes("  Hola  \r\n\r\n\r\n\r\nmundo "))).toBe("Hola\n\nmundo");
  });

  it("rechaza formatos no admitidos, archivos vacíos o dañados", async () => {
    await expect(extractDocument("a.exe", bytes("x"))).rejects.toThrow(/PDF/);
    await expect(extractDocument("a.txt", bytes("   "))).rejects.toThrow(/No se encontró texto/);
    await expect(extractDocument("a.pdf", bytes("esto no es un pdf"))).rejects.toThrow(/No se pudo leer/);
    await expect(extractTables("a.xlsx", bytes("no"))).rejects.toThrow(/Excel/);
  });

  it("importa Excel y CSV como filas", async () => {
    const rows = [["Servicio", "Precio"], ["Implante", "2500"]];
    expect(await extractTables("p.xlsx", xlsx(rows))).toEqual([{ sheet: "", rows }]);
    expect((await extractTables("p.csv", bytes("﻿Servicio;Precio\r\nImplante;2500\r\n;\r\n")))[0].rows).toEqual(rows);
    // CSV de Excel en español (Windows-1252).
    expect((await extractTables("p.csv", new Uint8Array(Buffer.from("Ubicación,Año\nSur,2026\n", "latin1"))))[0].rows[0]).toEqual(["Ubicación", "Año"]);
    expect(parseCsv('a,b\n"x, y","dijo ""hola"""\n')).toEqual([["a", "b"], ["x, y", 'dijo "hola"']]);
    expect(tableToText(rows)).toBe("Servicio: Implante | Precio: 2500");
  });
});

describe("búsqueda del agente", () => {
  let db: Db;
  beforeEach(async () => {
    ({ db } = await createTestDb());
  });

  it("encuentra el trozo aunque cambien tildes y plurales, e ignora lo desactivado", async () => {
    const filler = Array.from({ length: 60 }, (_, i) => `Línea de relleno número ${i} sobre otra cosa distinta.`).join("\n");
    await db.insert(knowledgeDocuments).values([
      { kind: "file", title: "Manual", content: `${filler}\nOfrecemos financiación de implantes en cuotas.` },
      { kind: "text", title: "Antiguo", content: "Los implantes ya no se financian.", active: false },
    ]);
    const found = await searchDocuments(db, "¿Tienen financiacion para un implante?");
    expect(found).toHaveLength(1);
    expect(found[0].documento).toBe("Manual");
    expect(found[0].texto).toContain("cuotas");
    expect(found[0].texto.length).toBeLessThanOrEqual(1200);
    expect(await searchDocuments(db, "helicópteros")).toEqual([]);
  });

  it("no corta las filas al partir", () => {
    const lines = Array.from({ length: 100 }, (_, i) => `Fila: ${i} | Precio: ${i * 10}`);
    expect(chunkText(lines.join("\n")).join("\n").split("\n")).toEqual(lines);
  });
});
