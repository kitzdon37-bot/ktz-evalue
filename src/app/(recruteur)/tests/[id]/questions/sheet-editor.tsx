"use client";

import { useMemo, useState } from "react";
import { input } from "@/components/ui";
import { cellName, loadSheetEngine } from "@/lib/sheet/engine";
import { MAX_SHEET_COLS, MAX_SHEET_ROWS, type SheetSpec } from "@/lib/tests/model";

// Éditeur d'un exercice tableur : le recruteur remplit la feuille comme dans Excel (données ET
// bonnes formules), puis choisit les cellules que le candidat devra remplir. Ces cellules sont
// cachées au candidat ; leur contenu sert de corrigé (valeur attendue recalculée à l'écran).
export function SheetEditor({ initial }: { initial: SheetSpec | undefined }) {
  const engine = useMemo(() => loadSheetEngine(), []);
  const [rows, setRows] = useState(initial?.rows ?? 6);
  const [cols, setCols] = useState(initial?.cols ?? 4);
  const [cells, setCells] = useState<Record<string, string>>(initial?.cells ?? {});
  const [targets, setTargets] = useState<{ cell: string; formula: boolean }[]>(initial?.targets ?? []);
  const [tolerance, setTolerance] = useState(String(initial?.tolerance ?? 0.01).replace(".", ","));
  const [selected, setSelected] = useState("A1");

  const values = useMemo(() => engine.evaluate(cells), [engine, cells]);
  const targetSet = new Set(targets.map((t) => t.cell));
  const inside = (k: string) => {
    const m = /^([A-Z]+)(\d+)$/.exec(k);
    if (!m) return false;
    const c = m[1].split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    return c < cols && Number(m[2]) <= rows;
  };
  const spec: SheetSpec = {
    rows,
    cols,
    cells: Object.fromEntries(Object.entries(cells).filter(([k, v]) => v.trim() && inside(k))),
    targets: targets.filter((t) => inside(t.cell)),
    tolerance: Math.max(0, Number.parseFloat(tolerance.replace(",", ".")) || 0),
  };

  function toggleTarget(k: string) {
    setTargets((ts) => (ts.some((t) => t.cell === k) ? ts.filter((t) => t.cell !== k) : [...ts, { cell: k, formula: true }]));
  }

  return (
    <div className="space-y-3">
      <input type="hidden" name="sheet" value={JSON.stringify(spec)} />
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="text-xs font-semibold text-stone-600">
          Lignes
          <select value={rows} onChange={(e) => setRows(Number(e.target.value))} className={`${input} mt-1 w-20`}>
            {Array.from({ length: MAX_SHEET_ROWS - 1 }, (_, i) => i + 2).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-stone-600">
          Colonnes
          <select value={cols} onChange={(e) => setCols(Number(e.target.value))} className={`${input} mt-1 w-20`}>
            {Array.from({ length: MAX_SHEET_COLS - 1 }, (_, i) => i + 2).map((n) => (
              <option key={n} value={n}>
                {n} ({engine.col(0)}–{engine.col(n - 1)})
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-stone-600">
          Écart toléré sur les nombres
          <input value={tolerance} onChange={(e) => setTolerance(e.target.value)} className={`${input} mt-1 w-24`} inputMode="decimal" />
        </label>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
        <b className="rounded border border-stone-300 bg-white px-2 font-mono text-xs">{selected}</b>
        <span className="truncate font-mono text-stone-600">{cells[selected] || "(vide)"}</span>
        <span className="ml-auto shrink-0 text-xs text-stone-500">= {engine.display(values[selected] ?? null) || "—"}</span>
        <button
          type="button"
          onClick={() => toggleTarget(selected)}
          className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${targetSet.has(selected) ? "bg-orange-600 text-white" : "border border-orange-300 bg-white text-orange-700"}`}
        >
          {targetSet.has(selected) ? "✓ À remplir par le candidat" : "Marquer « à remplir par le candidat »"}
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-stone-200">
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-9 border border-stone-200 bg-stone-100" />
              {Array.from({ length: cols }, (_, c) => (
                <th key={c} className="border border-stone-200 bg-stone-100 px-2 py-1 text-xs font-semibold text-stone-500">
                  {engine.col(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th className="border border-stone-200 bg-stone-100 text-xs font-semibold text-stone-500">{r + 1}</th>
                {Array.from({ length: cols }, (_, c) => {
                  const k = cellName(c, r);
                  const t = targetSet.has(k);
                  return (
                    <td key={k} className={`border border-stone-200 p-0 ${t ? "bg-orange-50" : ""}`}>
                      <input
                        value={cells[k] ?? ""}
                        onFocus={() => setSelected(k)}
                        onChange={(e) => setCells((cs) => ({ ...cs, [k]: e.target.value }))}
                        aria-label={`Cellule ${k}`}
                        spellCheck={false}
                        className={`h-9 w-28 min-w-full bg-transparent px-2 font-mono text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-orange-400 ${t ? "font-semibold text-orange-900" : ""}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {targets.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-stone-600">Cellules à remplir par le candidat (cachées pendant le test) :</p>
          {targets.map((t) => (
            <div key={t.cell} className="flex flex-wrap items-center gap-3 rounded-lg border border-orange-200 bg-orange-50/60 px-3 py-1.5 text-sm">
              <b className="font-mono">{t.cell}</b>
              <span className="text-stone-600">
                Réponse attendue : <b>{engine.display(values[t.cell] ?? null) || "— (écrivez la bonne réponse dans la cellule)"}</b>
              </span>
              <label className="flex items-center gap-1.5 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={t.formula}
                  onChange={(e) => setTargets((ts) => ts.map((x) => (x.cell === t.cell ? { ...x, formula: e.target.checked } : x)))}
                />
                Formule obligatoire (=…)
              </label>
              <button type="button" onClick={() => toggleTarget(t.cell)} className="ml-auto text-xs text-stone-500 underline">
                Retirer
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-stone-500">
          Remplissez la feuille (données et bonnes formules, ex. <code>=SOMME(D2:D4)</code>), puis cliquez sur une cellule et sur « Marquer à
          remplir par le candidat ».
        </p>
      )}
      <p className="text-xs text-stone-500">
        Formules reconnues (français ou anglais) : SOMME, MOYENNE, MIN, MAX, NB, NBVAL, ARRONDI, SI, ET, OU, SOMME.SI, NB.SI, MOYENNE.SI,
        RECHERCHEV, CONCATENER, SIERREUR… et les opérations + − × ÷ %.
      </p>
    </div>
  );
}
