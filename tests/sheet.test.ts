import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { loadSheetEngine, SHEET_ENGINE_JS } from "@/lib/sheet/engine";
import { candidateSheet, cleanEntries, givenCells, gradeSheet } from "@/lib/scoring/sheet";
import { SHEET_CLIENT_JS, sheetField } from "@/lib/candidate/sheet-view";
import { blankSheet } from "@/lib/tests/question-form";
import { checkQuestion, type QuestionData } from "@/lib/tests/model";

const e = loadSheetEngine();
const calc = (cells: Record<string, string>, k: string) => e.display(e.evaluate(cells)[k] ?? null);

describe("moteur de tableur", () => {
  it("lit les nombres à la française, les pourcentages et les montants avec espaces", () => {
    expect(calc({ A1: "1 500", A2: "2,5", A3: "15 %", B1: "=A1+A2+A3" }, "B1")).toBe("1502,65");
  });

  it("calcule les fonctions courantes, en français et en anglais", () => {
    const cells = {
      A1: "3", A2: "2", A3: "10",
      B1: "1500", B2: "2750", B3: "250",
      C1: "=A1*B1", C2: "=A2*B2", C3: "=A3*B3",
      D1: "=SOMME(C1:C3)", D2: "=SUM(C1:C3)", D3: "=MOYENNE(B1:B3)", D4: "=ARRONDI(D3/7;2)", D5: "=ROUND(D3/7,2)",
      D6: '=SI(D1>10000;"Gros";"Petit")', D7: '=NB.SI(A1:A3;">2")', D8: '=SOMME.SI(A1:A3;">2";C1:C3)', D9: "=MAX(B1:B3)-MIN(B1:B3)",
    };
    const v = e.evaluate(cells);
    expect(v.D1).toBe(12500);
    expect(v.D2).toBe(12500);
    expect(v.D3).toBe(1500);
    expect(v.D4).toBe(214.29);
    expect(v.D5).toBe(214.29);
    expect(v.D6).toBe("Gros");
    expect(v.D7).toBe(2);
    expect(v.D8).toBe(7000);
    expect(v.D9).toBe(2500);
  });

  it("RECHERCHEV trouve une ligne sans tenir compte des majuscules", () => {
    expect(calc({ A1: "Riz", B1: "4500", A2: "Huile", B2: "1750", C1: '=RECHERCHEV("huile";A1:B2;2;FAUX)' }, "C1")).toBe("1750");
  });

  it("signale les erreurs comme Excel", () => {
    expect(calc({ A1: "=1/0" }, "A1")).toBe("#DIV/0!");
    expect(calc({ A1: "=A1+1" }, "A1")).toBe("#CIRC!");
    expect(calc({ A1: "=INCONNU(2)" }, "A1")).toBe("#NOM?");
    expect(calc({ A1: '=SIERREUR(1/0;"oups")' }, "A1")).toBe("oups");
  });

  it("est écrit en JavaScript ancien, pour les vieux téléphones des candidats", () => {
    for (const src of [SHEET_ENGINE_JS, SHEET_CLIENT_JS]) {
      expect(src).not.toMatch(/=>/);
      expect(src).not.toMatch(/\b(let|const|class)\s/);
      expect(src).not.toContain("`");
      expect(() => new Function(src.includes("KTZSheet=") ? src : `var K={sg:{}},KTZSheet={};${src}`)).not.toThrow();
    }
  });
});

describe("correction d'un exercice tableur", () => {
  const spec = blankSheet(); // facture : D2, D3, D4, D5 à remplir, formule obligatoire

  it("ne montre jamais au candidat les cellules à remplir (les réponses)", () => {
    const given = givenCells(spec);
    for (const t of spec.targets) expect(given[t.cell]).toBeUndefined();
    const { html } = sheetField(spec);
    expect(html).not.toContain("SOMME(D2:D4)");
    expect(html).not.toContain("=B2*C2");
    expect(html).toContain("Riz");
  });

  it("donne tous les points pour des formules justes", () => {
    const r = gradeSheet(spec, { D2: "=B2*C2", D3: "=B3*C3", D4: "=C4*B4", D5: "=SUM(D2:D4)" }, 4);
    expect(r.score).toBe(4);
    expect(r.results.every((x) => x.ok)).toBe(true);
  });

  it("refuse un nombre tapé à la main quand une formule est exigée", () => {
    const r = gradeSheet(spec, { D2: "13500", D3: "=B3*C3", D4: "=B4*C4", D5: "=SOMME(D2:D4)" }, 4);
    expect(r.results.find((x) => x.cell === "D2")).toMatchObject({ ok: false, formulaMissing: true });
    expect(r.score).toBe(3);
  });

  it("compte faux un mauvais résultat, et le total qui en dépend", () => {
    const r = gradeSheet(spec, { D2: "=B2+C2", D3: "=B3*C3", D4: "=B4*C4", D5: "=SOMME(D2:D4)" }, 4);
    expect(r.results.filter((x) => !x.ok).map((x) => x.cell)).toEqual(["D2", "D5"]);
    expect(r.score).toBe(2);
  });

  it("empêche le candidat de modifier les données ou d'écrire hors de la feuille", () => {
    const cells = candidateSheet(spec, { B2: "0", C2: "0", Z99: "=1", D2: "=B2*C2" });
    expect(cells.B2).toBe("3");
    expect(cells.Z99).toBeUndefined();
    expect(cleanEntries(spec, { B2: "0", Z99: "1", D2: "=B2*C2", D3: 5 })).toEqual({ D2: "=B2*C2" });
  });

  it("la feuille d'exemple est une question valable", () => {
    const q: QuestionData = {
      type: "SPREADSHEET", prompt: "Complétez la facture : montants et total.", image: null, choices: null,
      correctAnswer: { sheet: spec }, rubric: null, explanation: null, difficulty: "BEGINNER", suggestedTimeSec: 300, points: 4,
    };
    expect(checkQuestion(q)).toEqual([]);
    expect(checkQuestion({ ...q, correctAnswer: { sheet: { ...spec, targets: [] } } })).toContain(
      "Marquez au moins une cellule « à remplir par le candidat ».",
    );
  });
});
