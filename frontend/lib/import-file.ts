import { toE164 } from "./phone";
import type { Employee } from "./types";

export async function employeesFromFile(file: File): Promise<Employee[]> {
  const rows = file.name.toLowerCase().endsWith(".csv") ? parseCsv(await file.text()) : await parseSheet(file);
  return rows
    .map((row) => {
      const fullName = cell(row, ["nombre", "name", "empleado", "full_name"]);
      if (!fullName) return null;
      const employee: Employee = {
        id: crypto.randomUUID(),
        fullName,
        role: cell(row, ["rol", "role", "cargo"]) || "General",
        area: cell(row, ["area", "área", "zona"]) || "",
        documentId: cell(row, ["documento", "cedula", "cédula", "document_id"]),
        phone: toE164(cell(row, ["telefono", "teléfono", "celular", "whatsapp", "phone"])),
        active: true,
        blocked: [],
      };
      return employee;
    })
    .filter((row): row is Employee => Boolean(row));
}

function cell(row: Record<string, string>, keys: string[]) {
  const folded = new Map(Object.entries(row).map(([key, value]) => [fold(key), String(value ?? "").trim()]));
  for (const key of keys) {
    const value = folded.get(fold(key));
    if (value) return value;
  }
  return "";
}

function fold(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function parseCsv(text: string) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return [];
  const headers = splitCsv(lines[0]);
  return lines.slice(1).map((line) => {
    const values = splitCsv(line);
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
  });
}

function splitCsv(line: string) {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else quoted = !quoted;
    } else if ((char === "," || char === ";") && !quoted) {
      cells.push(current.trim());
      current = "";
    } else current += char;
  }
  cells.push(current.trim());
  return cells;
}

async function parseSheet(file: File) {
  const XLSX = await import("xlsx");
  const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = book.Sheets[book.SheetNames[0]];
  return XLSX.utils.sheet_to_json<Record<string, string>>(sheet, { defval: "", raw: false });
}
