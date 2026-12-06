import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/ui";
import { ExcelSheet } from "@/components/sheet/excel-sheet";

export const metadata: Metadata = { title: "Tableur" };

// Tableur libre type Excel, pour les démonstrations et pour préparer les exercices tableur.
export default function TableurPage() {
  return (
    <div>
      <PageTitle
        eyebrow="Outil"
        title="Tableur (type Excel)"
        subtitle="Une feuille de calcul complète, directement dans le site : faites vos démonstrations, testez une formule ou préparez un exercice. Mêmes formules que dans les tests (SOMME, MOYENNE, SI, RECHERCHEV…)."
      />
      <ExcelSheet />
      <p className="mt-4 text-sm text-stone-600">
        Pour évaluer un candidat sur Excel, ajoutez une question « Exercice tableur » dans un de vos{" "}
        <Link href="/tests" className="font-semibold text-brand-700 underline">
          tests
        </Link>
        : il remplira une feuille comme celle-ci et sera noté automatiquement.
      </p>
    </div>
  );
}
