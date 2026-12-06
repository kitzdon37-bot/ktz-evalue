import { describe, expect, it } from "vitest";
import { shiftRefs } from "@/components/sheet/excel-sheet";

describe("shiftRefs (copier-coller d'une formule, comme Excel)", () => {
  it("décale les références relatives", () => {
    expect(shiftRefs("=MOYENNE(B2:B5)", 1, 0)).toBe("=MOYENNE(C2:C5)");
    expect(shiftRefs("=B2*C2", 0, 1)).toBe("=B3*C3");
  });
  it("garde les références bloquées par $", () => {
    expect(shiftRefs("=B2*$D$1", 0, 3)).toBe("=B5*$D$1");
    expect(shiftRefs("=$A2+A$1", 2, 2)).toBe("=$A4+C$1");
  });
  it("ne touche ni au texte entre guillemets ni aux noms de fonctions", () => {
    expect(shiftRefs('=SI(A1>10;"B2";"C3")', 1, 1)).toBe('=SI(B2>10;"B2";"C3")');
    expect(shiftRefs("=LOG10(A1)", 1, 0)).toBe("=LOG10(B1)");
  });
  it("met #REF! si la référence sort de la feuille", () => {
    expect(shiftRefs("=A1", -1, 0)).toBe("=#REF!");
  });
});
