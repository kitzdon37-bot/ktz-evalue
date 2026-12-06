"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Eraser, FileSpreadsheet, Maximize2, Minimize2, Plus, Sigma, Undo2, Upload } from "lucide-react";
import { loadSheetEngine } from "@/lib/sheet/engine";

// Tableur libre « comme Excel » : toutes les cellules sont modifiables. Sert aux démonstrations
// (montrer une formule, préparer un exercice, faire pratiquer un candidat). Même moteur de calcul
// que les exercices tableur des tests : ce qui marche ici marche à l'identique dans un test.

type Pos = { c: number; r: number };
type Cells = Record<string, string>;

const STORAGE_KEY = "ktz_tableur_v1";
const MAX_ROWS = 200;
const MAX_COLS = 26;

const EXAMPLES: { label: string; rows: number; cols: number; cells: Cells }[] = [
  {
    label: "Facture",
    rows: 20,
    cols: 8,
    cells: {
      A1: "Article", B1: "Quantité", C1: "Prix unitaire (FCFA)", D1: "Total",
      A2: "Riz (sac 25 kg)", B2: "4", C2: "18500", D2: "=B2*C2",
      A3: "Huile (bidon 5 L)", B3: "6", C3: "7500", D3: "=B3*C3",
      A4: "Sucre (kg)", B4: "10", C4: "900", D4: "=B4*C4",
      A5: "Savon (carton)", B5: "2", C5: "12000", D5: "=B5*C5",
      C7: "Sous-total", D7: "=SOMME(D2:D5)",
      C8: "Remise 5 %", D8: "=SI(D7>100000;D7*5%;0)",
      C9: "Total à payer", D9: "=D7-D8",
    },
  },
  {
    label: "Notes d'élèves",
    rows: 20,
    cols: 8,
    cells: {
      A1: "Élève", B1: "Maths", C1: "Français", D1: "Sciences", E1: "Moyenne", F1: "Résultat",
      A2: "Ndoumba", B2: "14", C2: "12", D2: "15", E2: "=ARRONDI(MOYENNE(B2:D2);2)", F2: '=SI(E2>=10;"Admis";"Ajourné")',
      A3: "Yakité", B3: "8", C3: "11", D3: "9", E3: "=ARRONDI(MOYENNE(B3:D3);2)", F3: '=SI(E3>=10;"Admis";"Ajourné")',
      A4: "Gbazoui", B4: "16", C4: "15", D4: "17", E4: "=ARRONDI(MOYENNE(B4:D4);2)", F4: '=SI(E4>=10;"Admis";"Ajourné")',
      A5: "Mbali", B5: "10", C5: "9", D5: "12", E5: "=ARRONDI(MOYENNE(B5:D5);2)", F5: '=SI(E5>=10;"Admis";"Ajourné")',
      D7: "Nombre d'admis", E7: '=NB.SI(F2:F5;"Admis")',
      D8: "Meilleure moyenne", E8: "=MAX(E2:E5)",
    },
  },
  {
    label: "Budget mensuel",
    rows: 20,
    cols: 8,
    cells: {
      A1: "Poste", B1: "Prévu", C1: "Réel", D1: "Écart", E1: "Alerte",
      A2: "Loyer", B2: "75000", C2: "75000", D2: "=C2-B2", E2: '=SI(D2>0;"Dépassement";"OK")',
      A3: "Carburant", B3: "40000", C3: "52000", D3: "=C3-B3", E3: '=SI(D3>0;"Dépassement";"OK")',
      A4: "Électricité", B4: "25000", C4: "21000", D4: "=C4-B4", E4: '=SI(D4>0;"Dépassement";"OK")',
      A5: "Communication", B5: "15000", C5: "18000", D5: "=C5-B5", E5: '=SI(D5>0;"Dépassement";"OK")',
      A7: "Total", B7: "=SOMME(B2:B5)", C7: "=SOMME(C2:C5)", D7: "=C7-B7",
      A8: "Taux de dépense", C8: "=ARRONDI(C7/B7*100;1)",
    },
  },
];

const FUNCTIONS: [string, string][] = [
  ["=SOMME(A1:A5)", "Additionne une plage"],
  ["=MOYENNE(A1:A5)", "Moyenne"],
  ["=MIN(…) / =MAX(…)", "Plus petite / plus grande valeur"],
  ["=NB(A1:A5) / =NBVAL(…)", "Compte les nombres / les cellules non vides"],
  ["=SI(A1>10;\"Oui\";\"Non\")", "Condition"],
  ["=ET(…) / =OU(…) / =NON(…)", "Logique"],
  ["=SOMME.SI(A1:A5;\">0\")", "Somme sous condition"],
  ["=NB.SI(A1:A5;\"Admis\")", "Compte sous condition"],
  ["=MOYENNE.SI(…)", "Moyenne sous condition"],
  ["=RECHERCHEV(x;A1:C9;2;FAUX)", "Recherche dans un tableau"],
  ["=ARRONDI(A1;2)", "Arrondi (aussi ARRONDI.SUP / .INF)"],
  ["=CONCATENER(A1;\" \";B1)", "Assemble des textes (ou A1&B1)"],
  ["=MAJUSCULE(A1) / =GAUCHE(A1;3)", "Textes"],
  ["=SIERREUR(A1/B1;0)", "Valeur si erreur"],
];

const colName = (i: number) => {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};
const key = (p: Pos) => colName(p.c) + (p.r + 1);

/** Décale les références d'une formule (B2 → C3 pour dc=1, dr=1), sauf celles bloquées par « $ »
 *  et le texte entre guillemets. Une référence qui sortirait de la feuille devient #REF!. */
export function shiftRefs(formula: string, dc: number, dr: number): string {
  return formula
    .split(/("[^"]*")/)
    .map((part) =>
      part.startsWith('"')
        ? part
        : part.replace(/(\$?)([A-Z]{1,2})(\$?)(\d+)(?![\d(A-Za-z_.])/g, (m, dcol: string, col: string, drow: string, row: string, offset: number, all: string) => {
            // Lettres collées à un nom de fonction (ex. LOG10) : on ne touche pas
            if (offset > 0 && /[A-Za-z_.]/.test(all[offset - 1])) return m;
            const c0 = col.split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
            const c = dcol ? c0 : c0 + dc;
            const r = drow ? Number(row) : Number(row) + dr;
            if (c < 0 || r < 1) return "#REF!";
            return `${dcol}${colName(c)}${drow}${r}`;
          }),
    )
    .join("");
}

export function ExcelSheet() {
  const engine = useMemo(() => loadSheetEngine(), []);
  const [rows, setRows] = useState(30);
  const [cols, setCols] = useState(10);
  const [cells, setCells] = useState<Cells>({});
  const [sel, setSel] = useState<Pos>({ c: 0, r: 0 });
  const [anchor, setAnchor] = useState<Pos | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [full, setFull] = useState(false);
  const [help, setHelp] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [kbPos, setKbPos] = useState({ top: 24, left: 40 });
  const history = useRef<Cells[]>([]);
  const gridRef = useRef<HTMLDivElement>(null);
  const kb = useRef<HTMLInputElement>(null);
  const copied = useRef<{ c: number; r: number; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const values = useMemo(() => engine.evaluate(cells), [engine, cells]);

  // Reprend la dernière feuille (dans ce navigateur). Lu après l'affichage : localStorage
  // n'existe pas côté serveur.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved?.cells) {
        setCells(saved.cells);
        setRows(Math.min(MAX_ROWS, saved.rows || 30));
        setCols(Math.min(MAX_COLS, saved.cols || 10));
      }
    } catch {}
    setLoaded(true);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ rows, cols, cells }));
    } catch {}
  }, [loaded, rows, cols, cells]);

  const update = useCallback((changes: Cells) => {
    setCells((prev) => {
      history.current.push(prev);
      if (history.current.length > 100) history.current.shift();
      const next = { ...prev };
      for (const [k, v] of Object.entries(changes)) {
        if (v.trim() === "") delete next[k];
        else next[k] = v;
      }
      return next;
    });
  }, []);

  const undo = () => {
    const prev = history.current.pop();
    if (prev) setCells(prev);
  };

  const range = useMemo(() => {
    const a = anchor ?? sel;
    return { c1: Math.min(a.c, sel.c), c2: Math.max(a.c, sel.c), r1: Math.min(a.r, sel.r), r2: Math.max(a.r, sel.r) };
  }, [anchor, sel]);
  const inRange = (c: number, r: number) => c >= range.c1 && c <= range.c2 && r >= range.r1 && r <= range.r2;
  const multi = range.c1 !== range.c2 || range.r1 !== range.r2;

  // Barre d'état comme Excel : somme, moyenne, nombre de la sélection
  const stats = useMemo(() => {
    if (!multi) return null;
    let sum = 0;
    let n = 0;
    let filled = 0;
    for (let r = range.r1; r <= range.r2; r++)
      for (let c = range.c1; c <= range.c2; c++) {
        const v = values[key({ c, r })];
        if (v !== null && v !== undefined && v !== "") filled++;
        if (typeof v === "number") {
          sum += v;
          n++;
        }
      }
    return { sum, n, filled, avg: n ? sum / n : null };
  }, [multi, range, values]);

  // Un seul champ clavier, toujours actif (invisible) : aucune frappe n'est perdue, même rapide.
  const focusGrid = () => requestAnimationFrame(() => kb.current?.focus({ preventScroll: true }));

  const select = (p: Pos, extend = false) => {
    const q = { c: Math.max(0, Math.min(cols - 1, p.c)), r: Math.max(0, Math.min(rows - 1, p.r)) };
    if (extend) setAnchor((a) => a ?? sel);
    else setAnchor(null);
    setSel(q);
    requestAnimationFrame(() => {
      const cell = document.getElementById(`cell-${key(q)}`);
      const box = gridRef.current;
      if (!cell || !box) return;
      // Le champ clavier suit la cellule choisie : taper ne fait jamais défiler ailleurs
      setKbPos({ top: cell.offsetTop, left: cell.offsetLeft });
      // Fait défiler la grille seulement (pas la page)
      const cr = cell.getBoundingClientRect();
      const br = box.getBoundingClientRect();
      if (cr.bottom > br.bottom) box.scrollTop += cr.bottom - br.bottom + 4;
      else if (cr.top < br.top + 24) box.scrollTop -= br.top + 24 - cr.top;
      if (cr.right > br.right) box.scrollLeft += cr.right - br.right + 4;
      else if (cr.left < br.left + 40) box.scrollLeft -= br.left + 40 - cr.left;
    });
  };

  const startEdit = () => {
    setDraft(cells[key(sel)] ?? "");
    setEditing(true);
    requestAnimationFrame(() => {
      const el = kb.current;
      if (el) {
        el.focus({ preventScroll: true });
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  };

  const commit = (value: string, move?: Pos) => {
    update({ [key(sel)]: value.trim() });
    setEditing(false);
    setDraft("");
    if (move) select(move);
    focusGrid();
  };

  const cancel = () => {
    setEditing(false);
    setDraft("");
    focusGrid();
  };

  const clearRange = () => {
    const ch: Cells = {};
    for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) ch[key({ c, r })] = "";
    update(ch);
  };

  // Copier / coller au format d'Excel (tabulations) : on peut coller depuis un vrai Excel
  const copyText = () => {
    const lines: string[] = [];
    for (let r = range.r1; r <= range.r2; r++) {
      const line: string[] = [];
      for (let c = range.c1; c <= range.c2; c++) line.push(cells[key({ c, r })] ?? "");
      lines.push(line.join("\t"));
    }
    const text = lines.join("\n");
    copied.current = { c: range.c1, r: range.r1, text };
    return text;
  };
  const pasteText = (raw: string) => {
    const text = raw.replace(/\r/g, "").replace(/\n$/, "");
    const lines = text.split("\n");
    // Collé depuis cette feuille : les formules se décalent comme dans Excel (B2 → C2)
    const from = copied.current?.text === text ? copied.current : null;
    const dc = from ? sel.c - from.c : 0;
    const dr = from ? sel.r - from.r : 0;
    const ch: Cells = {};
    let maxR = 0;
    let maxC = 0;
    lines.forEach((line, i) =>
      line.split("\t").forEach((v, j) => {
        const p = { c: sel.c + j, r: sel.r + i };
        if (p.c < MAX_COLS && p.r < MAX_ROWS) {
          ch[key(p)] = from && v.startsWith("=") ? shiftRefs(v, dc, dr) : v;
          maxR = Math.max(maxR, p.r + 1);
          maxC = Math.max(maxC, p.c + 1);
        }
      }),
    );
    if (maxR > rows) setRows(Math.min(MAX_ROWS, maxR));
    if (maxC > cols) setCols(Math.min(MAX_COLS, maxC));
    update(ch);
  };

  // Touches du champ clavier. Hors saisie : déplacements et raccourcis ; un caractère tapé
  // remplit le champ (comportement normal du navigateur) et démarre la saisie.
  const onKbKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const value = e.currentTarget.value;
    const dir = (k: string): Pos | null =>
      k === "ArrowUp" ? { c: sel.c, r: sel.r - 1 }
      : k === "ArrowDown" ? { c: sel.c, r: sel.r + 1 }
      : k === "ArrowLeft" ? { c: sel.c - 1, r: sel.r }
      : k === "ArrowRight" ? { c: sel.c + 1, r: sel.r }
      : null;
    if (editing) {
      if (e.key === "Enter") {
        e.preventDefault();
        commit(value, { c: sel.c, r: sel.r + (e.shiftKey ? -1 : 1) });
      } else if (e.key === "Tab") {
        e.preventDefault();
        commit(value, { c: sel.c + (e.shiftKey ? -1 : 1), r: sel.r });
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !value.startsWith("=")) {
        // Comme Excel : une flèche valide la saisie et change de cellule
        e.preventDefault();
        commit(value, dir(e.key)!);
      }
      return;
    }
    const ctrl = e.ctrlKey || e.metaKey;
    const move = dir(e.key);
    if (move) {
      e.preventDefault();
      select(move, e.shiftKey);
    } else if (e.key === "Enter") {
      e.preventDefault();
      select({ c: sel.c, r: sel.r + (e.shiftKey ? -1 : 1) });
    } else if (e.key === "Tab") {
      e.preventDefault();
      select({ c: sel.c + (e.shiftKey ? -1 : 1), r: sel.r });
    } else if (e.key === "F2") {
      e.preventDefault();
      startEdit();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      clearRange();
    } else if (ctrl && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
    }
  };

  // Barre de formule : Entrée / Tab / Échap
  const onBarKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const value = e.currentTarget.value;
    if (e.key === "Enter") {
      e.preventDefault();
      commit(value, { c: sel.c, r: sel.r + 1 });
    } else if (e.key === "Tab") {
      e.preventDefault();
      commit(value, { c: sel.c + 1, r: sel.r });
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
  };

  // Pendant la saisie d'une formule, cliquer une cellule insère son adresse (comme dans Excel)
  const onCellMouseDown = (p: Pos, e: React.MouseEvent) => {
    e.preventDefault();
    if (editing && draft.startsWith("=") && /[=(;,+\-*/&<>:]$/.test(draft) && key(p) !== key(sel)) {
      setDraft((d) => d + key(p));
      focusGrid();
      return;
    }
    if (editing) commit(draft);
    select(p, e.shiftKey);
    focusGrid();
  };

  const exportCsv = () => {
    const lines: string[] = [];
    for (let r = 0; r < rows; r++) {
      const line: string[] = [];
      for (let c = 0; c < cols; c++) {
        const v = cells[key({ c, r })] ?? "";
        line.push(/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
      }
      lines.push(line.join(";"));
    }
    while (lines.length && /^;*$/.test(lines[lines.length - 1])) lines.pop();
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "tableur-ktz.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importCsv = async (file: File) => {
    const text = (await file.text()).replace(/^﻿/, "");
    const sep = text.split("\n")[0].includes(";") ? ";" : text.includes("\t") ? "\t" : ",";
    const ch: Cells = {};
    let maxR = 0;
    let maxC = 0;
    text
      .replace(/\r/g, "")
      .split("\n")
      .slice(0, MAX_ROWS)
      .forEach((line, r) => {
        // Découpage simple, qui respecte les guillemets
        const out: string[] = [];
        let cur = "";
        let q = false;
        for (let i = 0; i < line.length; i++) {
          const ch2 = line[i];
          if (q) {
            if (ch2 === '"' && line[i + 1] === '"') {
              cur += '"';
              i++;
            } else if (ch2 === '"') q = false;
            else cur += ch2;
          } else if (ch2 === '"') q = true;
          else if (ch2 === sep) {
            out.push(cur);
            cur = "";
          } else cur += ch2;
        }
        out.push(cur);
        out.slice(0, MAX_COLS).forEach((v, c) => {
          if (v.trim()) {
            ch[key({ c, r })] = v;
            maxR = Math.max(maxR, r + 1);
            maxC = Math.max(maxC, c + 1);
          }
        });
      });
    history.current.push(cells);
    setCells(ch);
    setRows(Math.max(30, Math.min(MAX_ROWS, maxR + 5)));
    setCols(Math.max(10, Math.min(MAX_COLS, maxC + 2)));
    select({ c: 0, r: 0 });
  };

  const loadExample = (i: number) => {
    const ex = EXAMPLES[i];
    history.current.push(cells);
    setCells(ex.cells);
    setRows(Math.max(30, ex.rows));
    setCols(Math.max(10, ex.cols));
    setEditing(false);
    select({ c: 0, r: 0 });
    focusGrid();
  };

  // Escape quitte le plein écran
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editing) setFull(false);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [full, editing]);

  const selKey = key(sel);
  const barValue = editing ? draft : (cells[selKey] ?? "");
  const tb = "inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50";
  const fmt = (n: number) => engine.display(Math.round(n * 100) / 100);

  const sheet = (
    <div className={full ? "fixed inset-0 z-[100] flex flex-col bg-white" : "flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm"}>
      {/* Ruban */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-stone-200 bg-emerald-700 px-3 py-2 text-white [scrollbar-width:none] sm:flex-wrap sm:overflow-visible">
        <FileSpreadsheet className="h-5 w-5 shrink-0" />
        <span className="mr-2 hidden shrink-0 text-sm font-bold sm:inline">Tableur KTZ</span>
        <button type="button" className={tb} onClick={undo} title="Annuler (Ctrl+Z)">
          <Undo2 className="h-3.5 w-3.5" /> Annuler
        </button>
        <select
          className="shrink-0 rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs font-semibold text-stone-700"
          value=""
          onChange={(e) => e.target.value !== "" && loadExample(Number(e.target.value))}
          aria-label="Charger un exemple"
        >
          <option value="">Exemples…</option>
          {EXAMPLES.map((ex, i) => (
            <option key={ex.label} value={i}>
              {ex.label}
            </option>
          ))}
        </select>
        <button type="button" className={tb} onClick={() => setRows((r) => Math.min(MAX_ROWS, r + 10))}>
          <Plus className="h-3.5 w-3.5" /> 10 lignes
        </button>
        <button type="button" className={tb} onClick={() => setCols((c) => Math.min(MAX_COLS, c + 1))}>
          <Plus className="h-3.5 w-3.5" /> Colonne
        </button>
        <button type="button" className={tb} onClick={() => setHelp((h) => !h)}>
          <Sigma className="h-3.5 w-3.5" /> Fonctions
        </button>
        <button type="button" className={tb} onClick={() => fileRef.current?.click()} title="Ouvrir un fichier CSV (enregistré depuis Excel)">
          <Upload className="h-3.5 w-3.5" /> Ouvrir CSV
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importCsv(f);
            e.target.value = "";
          }}
        />
        <button type="button" className={tb} onClick={exportCsv} title="Télécharger la feuille (s'ouvre dans Excel)">
          <Download className="h-3.5 w-3.5" /> Enregistrer
        </button>
        <button
          type="button"
          className={tb}
          onClick={() => {
            if (Object.keys(cells).length && !window.confirm("Effacer toute la feuille ?")) return;
            history.current.push(cells);
            setCells({});
            select({ c: 0, r: 0 });
          }}
        >
          <Eraser className="h-3.5 w-3.5" /> Tout effacer
        </button>
        <button type="button" className={`${tb} ml-auto`} onClick={() => setFull((f) => !f)}>
          {full ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          {full ? "Réduire" : "Plein écran"}
        </button>
      </div>

      {/* Barre de formule */}
      <div className="flex items-center gap-2 border-b border-stone-200 bg-stone-50 px-2 py-1.5">
        <span className="w-16 shrink-0 rounded-md border border-stone-300 bg-white px-2 py-1 text-center font-mono text-xs font-semibold">
          {multi ? `${key({ c: range.c1, r: range.r1 })}:${key({ c: range.c2, r: range.r2 })}` : selKey}
        </span>
        <span className="shrink-0 font-serif text-sm italic text-stone-500">fx</span>
        <input
          className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2 py-1 font-mono text-sm focus:border-emerald-600 focus:outline-none"
          value={barValue}
          placeholder="Tapez une valeur ou une formule, par ex. =SOMME(B2:B5)"
          onFocus={() => {
            if (!editing) {
              setDraft(cells[selKey] ?? "");
              setEditing(true);
            }
          }}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onBarKey}
          spellCheck={false}
          aria-label="Contenu de la cellule"
        />
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Grille */}
        <div
          ref={gridRef}
          className={`relative min-w-0 flex-1 overflow-auto outline-none ${full ? "" : "max-h-[65vh]"}`}
        >
          {/* Champ clavier invisible : reçoit toutes les frappes de la grille */}
          <input
            ref={kb}
            value={editing ? draft : ""}
            onChange={(e) => {
              setDraft(e.target.value);
              if (!editing) {
                setAnchor(null);
                setEditing(true);
              }
            }}
            onKeyDown={onKbKey}
            onCopy={(e) => {
              if (editing) return;
              e.preventDefault();
              e.clipboardData.setData("text/plain", copyText());
            }}
            onPaste={(e) => {
              if (editing) return;
              e.preventDefault();
              pasteText(e.clipboardData.getData("text"));
            }}
            autoComplete="off"
            spellCheck={false}
            aria-label={`Cellule ${selKey}`}
            style={{ top: kbPos.top, left: kbPos.left }}
            className="pointer-events-none absolute h-7 w-24 border-0 p-0 opacity-0"
          />
          <table className="border-collapse text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-20 h-6 w-10 border border-stone-200 bg-stone-100" />
                {Array.from({ length: cols }, (_, c) => (
                  <th
                    key={c}
                    className={`sticky top-0 z-10 h-6 min-w-[104px] border border-stone-200 px-1 text-xs font-semibold ${c >= range.c1 && c <= range.c2 ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-500"}`}
                  >
                    {colName(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }, (_, r) => (
                <tr key={r}>
                  <th
                    className={`sticky left-0 z-10 h-7 w-10 border border-stone-200 text-xs font-semibold ${r >= range.r1 && r <= range.r2 ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-500"}`}
                  >
                    {r + 1}
                  </th>
                  {Array.from({ length: cols }, (_, c) => {
                    const k = key({ c, r });
                    const isSel = c === sel.c && r === sel.r;
                    const v = values[k];
                    const err = engine.isError(v ?? null);
                    const num = typeof v === "number";
                    return (
                      <td
                        key={c}
                        id={`cell-${k}`}
                        onMouseDown={(e) => onCellMouseDown({ c, r }, e)}
                        onDoubleClick={() => startEdit()}
                        className={`relative h-7 min-w-[104px] max-w-[220px] cursor-cell overflow-hidden whitespace-nowrap border border-stone-200 px-1.5 ${
                          isSel ? "outline outline-2 -outline-offset-1 outline-emerald-600" : ""
                        } ${!isSel && inRange(c, r) ? "bg-emerald-50" : ""} ${num ? "text-right" : ""} ${err ? "text-red-600" : "text-stone-900"} ${
                          cells[k]?.startsWith("=") ? "font-medium" : ""
                        }`}
                      >
                        {isSel && editing ? (
                          <span className="absolute inset-0 flex items-center bg-white px-1.5 font-mono text-sm">
                            {draft}
                            <span className="ml-px inline-block h-4 w-px animate-pulse bg-stone-900" />
                          </span>
                        ) : (
                          engine.display(v ?? null)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {help && (
          <aside className="w-72 shrink-0 overflow-auto border-l border-stone-200 bg-stone-50 p-3 text-xs">
            <p className="mb-2 font-bold text-stone-800">Fonctions disponibles</p>
            <p className="mb-3 text-stone-500">Noms français ou anglais (SUM, IF…). Séparateur « ; » ou « , ». Cliquez une formule pour l&apos;insérer.</p>
            <ul className="space-y-1.5">
              {FUNCTIONS.map(([f, d]) => (
                <li key={f}>
                  <button
                    type="button"
                    className="w-full rounded-md bg-white p-1.5 text-left ring-1 ring-stone-200 hover:ring-emerald-400"
                    onClick={() => {
                      const first = f.split(" /")[0];
                      update({ [selKey]: first });
                      focusGrid();
                    }}
                  >
                    <code className="block font-semibold text-emerald-800">{f}</code>
                    <span className="text-stone-500">{d}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-stone-500">
              Raccourcis : flèches, Entrée, Tab, F2 (modifier), Suppr, Ctrl+C / Ctrl+V (aussi depuis Excel), Ctrl+Z, Maj+flèches pour sélectionner.
            </p>
          </aside>
        )}
      </div>

      {/* Barre d'état */}
      <div className="flex flex-wrap items-center gap-4 border-t border-stone-200 bg-stone-50 px-3 py-1.5 text-xs text-stone-600">
        <span>Feuille enregistrée automatiquement dans ce navigateur</span>
        {stats && (
          <span className="ml-auto flex gap-4 font-medium text-stone-800">
            {stats.avg !== null && <span>Moyenne : {fmt(stats.avg)}</span>}
            <span>Nb : {stats.filled}</span>
            {stats.n > 0 && <span>Somme : {fmt(stats.sum)}</span>}
          </span>
        )}
      </div>
    </div>
  );

  // Plein écran : la feuille est affichée directement dans <body>, au-dessus de tout le site
  return full ? createPortal(sheet, document.body) : sheet;
}
