// Correction des exercices tableur (type Excel), côté serveur uniquement.
import { cellName, loadSheetEngine, type SheetValue } from "@/lib/sheet/engine";
import type { SheetSpec } from "@/lib/tests/model";

export const MAX_SHEET_ENTRY_CHARS = 500;

export type SheetResult = { cell: string; ok: boolean; got: string; expected: string; formulaMissing?: boolean };

/** Toutes les adresses de la feuille (A1, B1… dans les limites rows × cols). */
export function sheetCells(spec: Pick<SheetSpec, "rows" | "cols">): string[] {
  const out: string[] = [];
  for (let r = 0; r < spec.rows; r++) for (let c = 0; c < spec.cols; c++) out.push(cellName(c, r));
  return out;
}

/** Cellules données au candidat : toute la feuille SAUF les réponses (cellules à remplir). */
export function givenCells(spec: SheetSpec): Record<string, string> {
  const targets = new Set(spec.targets.map((t) => t.cell));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(spec.cells)) if (!targets.has(k) && v.trim()) out[k] = v;
  return out;
}

/**
 * Feuille du candidat : cellules données + ce qu'il a saisi dans les cellules libres.
 * Il ne peut pas modifier une cellule donnée, ni écrire hors de la feuille.
 */
export function candidateSheet(spec: SheetSpec, entries: Record<string, string>): Record<string, string> {
  const given = givenCells(spec);
  const inside = new Set(sheetCells(spec));
  const cells: Record<string, string> = { ...given };
  for (const [k, v] of Object.entries(entries ?? {})) {
    if (!inside.has(k) || k in given || typeof v !== "string") continue;
    const s = v.slice(0, MAX_SHEET_ENTRY_CHARS);
    if (s.trim()) cells[k] = s;
  }
  return cells;
}

/** Garde uniquement les saisies valables (cellules libres de la feuille), pour l'enregistrement. */
export function cleanEntries(spec: SheetSpec, raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const given = givenCells(spec);
  const inside = new Set(sheetCells(spec));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!inside.has(k) || k in given || typeof v !== "string" || !v.trim()) continue;
    out[k] = v.slice(0, MAX_SHEET_ENTRY_CHARS);
  }
  return out;
}

function same(a: SheetValue, b: SheetValue, tolerance: number): boolean {
  const engine = loadSheetEngine();
  if (a === null || b === null) return a === b;
  if (engine.isError(a) || engine.isError(b)) return false;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= tolerance + 1e-9;
  if (typeof a === "boolean" || typeof b === "boolean") return a === b;
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

/** Compare chaque cellule à remplir avec la solution du recruteur, recalculée. */
export function gradeSheet(spec: SheetSpec, entries: Record<string, string>, points: number): { score: number; results: SheetResult[] } {
  const engine = loadSheetEngine();
  const expected = engine.evaluate(spec.cells);
  const cells = candidateSheet(spec, entries);
  const got = engine.evaluate(cells);
  const results = spec.targets.map((t): SheetResult => {
    const raw = cells[t.cell] ?? "";
    const formulaMissing = t.formula && raw.trim() !== "" && !raw.trim().startsWith("=");
    const ok = raw.trim() !== "" && !formulaMissing && same(got[t.cell] ?? null, expected[t.cell] ?? null, spec.tolerance);
    return {
      cell: t.cell,
      ok,
      got: raw.trim() ? `${raw.trim()}${raw.trim().startsWith("=") ? ` → ${engine.display(got[t.cell] ?? null)}` : ""}` : "",
      expected: engine.display(expected[t.cell] ?? null),
      ...(formulaMissing ? { formulaMissing: true } : {}),
    };
  });
  const okCount = results.filter((r) => r.ok).length;
  const score = results.length ? Math.round((okCount / results.length) * points * 10) / 10 : 0;
  return { score, results };
}
