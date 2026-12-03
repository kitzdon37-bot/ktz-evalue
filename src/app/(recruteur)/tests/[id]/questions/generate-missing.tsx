"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { btn } from "@/components/ui";
import { completeWithBank, generateNextSkillQuestions } from "../../actions";

// Génère les questions manquantes PAR ÉTAPES : une compétence par requête (chacune reste sous la
// limite d'environ 30 s de l'hébergeur), avec la progression affichée. `auto` : démarre seul
// (arrivée depuis « Générer le test complet avec l'IA »).
export function GenerateMissing({
  testId,
  missing,
  skillsToDo,
  auto = false,
}: {
  testId: string;
  missing: number;
  skillsToDo: number;
  auto?: boolean;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState(0);
  const [current, setCurrent] = useState<string | null>(null);
  const [created, setCreated] = useState(0);
  const [failed, setFailed] = useState<{ name: string; error: string }[]>([]);
  const [finished, setFinished] = useState(false);
  const [bankPending, startBank] = useTransition();
  const started = useRef(false);

  async function run() {
    if (started.current) return;
    started.current = true;
    setRunning(true);
    setFinished(false);
    setFailed([]);
    const skip: string[] = [];
    const tries = new Map<string, number>();
    let total = 0;
    // Garde-fou : au plus 6 étapes par compétence (lots de 10 questions + nouveaux essais).
    for (let i = 0; i < skillsToDo * 6 + 2; i++) {
      setStep(i + 1);
      setCurrent("…");
      let r;
      try {
        r = await generateNextSkillQuestions(testId, skip);
      } catch {
        r = { done: false, error: "Connexion interrompue." };
      }
      if (r.done) break;
      if (r.skillName) setCurrent(r.skillName);
      if (r.error) {
        // Échec d'une compétence (le plus souvent la limite par minute de l'IA gratuite) :
        // on patiente 30 s puis on réessaie, jusqu'à 3 fois, avant de l'abandonner.
        const n = r.skillId ? (tries.get(r.skillId) ?? 0) : 3;
        if (r.skillId && n < 3) {
          tries.set(r.skillId, n + 1);
          setCurrent(`${r.skillName} (limite de l'IA gratuite : nouvel essai dans 30 s)`);
          await new Promise((res) => setTimeout(res, 30_000));
          continue;
        }
        if (r.skillId) skip.push(r.skillId);
        setFailed((f) => [...f, { name: r.skillName ?? "?", error: r.error ?? "" }]);
        if (!r.skillId) break;
      } else {
        total += r.created ?? 0;
        setCreated(total);
      }
    }
    setRunning(false);
    setFinished(true);
    setCurrent(null);
    started.current = false;
    router.refresh();
  }

  useEffect(() => {
    if (auto) {
      // Retire ?generer=1 de l'adresse pour ne pas relancer en rechargeant la page.
      window.history.replaceState(null, "", window.location.pathname);
      void run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  const pct = skillsToDo > 0 ? Math.min(100, Math.round((Math.min(step, skillsToDo) / skillsToDo) * 100)) : 0;

  return (
    <div className="w-full space-y-2 sm:w-auto">
      {running ? (
        <div className="min-w-64 space-y-1.5">
          <p className="text-sm font-medium text-stone-800">
            L&apos;IA rédige les questions{current && current !== "…" ? <> — « {current} »</> : "…"}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-stone-200">
            <div className="h-full rounded-full bg-orange-500 transition-all duration-500" style={{ width: `${Math.max(8, pct)}%` }} />
          </div>
          <p className="text-xs text-stone-500">
            {created} question(s) rédigée(s) · ne fermez pas la page
          </p>
        </div>
      ) : (
        <button type="button" onClick={() => void run()} className={btn.primary}>
          Générer {missing} question(s) avec l&apos;IA
        </button>
      )}
      {finished && created > 0 && failed.length === 0 && (
        <p className="text-sm text-green-700">{created} question(s) rédigée(s) par l&apos;IA. Relisez-les ci-dessous.</p>
      )}
      {finished && failed.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            L&apos;IA n&apos;a pas pu rédiger les questions de : <strong>{failed.map((f) => f.name).join(", ")}</strong>.
            {" "}{failed[0].error}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void run()} className={btn.secondary}>
              Réessayer avec l&apos;IA
            </button>
            <button type="button" disabled={bankPending} onClick={() => startBank(() => completeWithBank(testId))} className={btn.secondary}>
              {bankPending ? "Préparation…" : "Compléter avec la banque KTZ (gratuit)"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
