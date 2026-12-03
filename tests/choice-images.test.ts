import { describe, expect, it } from "vitest";
import { parseQuestionForm } from "@/lib/tests/question-form";
import { checkQuestion, MAX_CHOICE_IMAGE_CHARS } from "@/lib/tests/model";

const pixel = "data:image/jpeg;base64," + "A".repeat(200);

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

describe("images dans les réponses d'un QCM", () => {
  it("accepte des réponses faites uniquement d'images", () => {
    const q = parseQuestionForm(
      "MCQ_SINGLE",
      form({ prompt: "Quel graphique montre une hausse des ventes ?", choice_image_0: pixel, choice_image_1: pixel, choice_2: "Aucun", correct: "0", suggestedTimeSec: "60", points: "1" }),
    );
    expect(q.choices).toEqual([
      { id: "a", text: "", image: pixel },
      { id: "b", text: "", image: pixel },
      { id: "c", text: "Aucun" },
    ]);
    expect(q.correctAnswer?.choiceIds).toEqual(["a"]);
    expect(checkQuestion(q)).toEqual([]);
  });

  it("ignore une image trop lourde ou d'un format non autorisé", () => {
    const heavy = "data:image/jpeg;base64," + "A".repeat(MAX_CHOICE_IMAGE_CHARS + 10);
    const q = parseQuestionForm(
      "MCQ_SINGLE",
      form({ prompt: "Question test", choice_0: "Oui", choice_image_0: heavy, choice_1: "Non", choice_image_1: "data:image/svg+xml;base64,AAAA", correct: "0" }),
    );
    expect(q.choices?.every((c) => !c.image)).toBe(true);
  });
});
