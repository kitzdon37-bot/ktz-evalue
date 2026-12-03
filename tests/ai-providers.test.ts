import { afterEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";

vi.mock("server-only", () => ({}));

import { extractJson, groqProvider, mistralProvider, retryDelayMs } from "@/lib/ai/openai-compatible";
import { redactPersonalData } from "@/lib/ai/grading";

const Schema = z.object({ questions: z.array(z.object({ prompt: z.string(), points: z.int() })) });
const req = { system: "Tu rédiges des questions.", prompt: "Deux questions.", schema: Schema };

function reply(content: string, status = 200) {
  return new Response(
    JSON.stringify({ model: "modele-test", choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5 } }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("IA gratuites (Mistral, Groq)", () => {
  it("lit le JSON, même entouré d'un bloc de code", () => {
    expect(extractJson('Voici :\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(extractJson('{"a": [1, 2]}')).toEqual({ a: [1, 2] });
    expect(() => extractJson("pas de json")).toThrow();
  });

  it("ne sont actives qu'avec une clé, et ne reçoivent les réponses des candidats que sur confirmation", () => {
    vi.stubEnv("MISTRAL_API_KEY", "");
    expect(mistralProvider.isConfigured()).toBe(false);
    vi.stubEnv("MISTRAL_API_KEY", "cle-de-test");
    expect(mistralProvider.isConfigured()).toBe(true);
    expect(mistralProvider.free).toBe(true);
    // Par défaut : aucune donnée de candidat.
    vi.stubEnv("MISTRAL_DONNEES_PROTEGEES", "");
    vi.stubEnv("GROQ_DONNEES_PROTEGEES", "");
    expect(mistralProvider.personalData).toBe(false);
    expect(groqProvider.personalData).toBe(false);
    // Le propriétaire confirme que son compte Groq protège les données.
    vi.stubEnv("GROQ_DONNEES_PROTEGEES", "oui");
    expect(groqProvider.personalData).toBe(true);
    expect(mistralProvider.personalData).toBe(false);
    vi.stubEnv("GROQ_DONNEES_PROTEGEES", "non");
    expect(groqProvider.personalData).toBe(false);
  });

  it("accepte aussi la clé Groq enregistrée sous le nom GROP_API_KEY", () => {
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("GROP_API_KEY", "");
    expect(groqProvider.isConfigured()).toBe(false);
    vi.stubEnv("GROP_API_KEY", "cle-de-test");
    expect(groqProvider.isConfigured()).toBe(true);
  });

  it("retire emails, liens et numéros de téléphone des réponses, sans toucher aux montants", () => {
    const out = redactPersonalData(
      "Contactez-moi : jean.dupont@gmail.com, +236 72 65 36 66 ou 75 12 34 56, voir https://exemple.com/cv. Budget : 15 000 000 FCFA, 120 bénéficiaires.",
    );
    expect(out).not.toContain("jean.dupont");
    expect(out).not.toContain("72 65 36 66");
    expect(out).not.toContain("75 12 34 56");
    expect(out).not.toContain("exemple.com");
    expect(out).toContain("15 000 000 FCFA");
    expect(out).toContain("120 bénéficiaires");
  });

  it("Groq passe aussitôt au modèle suivant quand le premier a atteint sa limite par minute", async () => {
    vi.stubEnv("GROQ_API_KEY", "cle-de-test");
    vi.stubEnv("GROQ_MODEL", "");
    const limit = new Response(JSON.stringify({ error: { message: "Rate limit reached. Please try again in 25.2s." } }), { status: 429 });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(limit)
      .mockResolvedValueOnce(reply('{"questions":[{"prompt":"Q1","points":1}]}'));
    vi.stubGlobal("fetch", fetchMock);
    const r = await groqProvider.generate(req);
    expect(r.data.questions[0].prompt).toBe("Q1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe("openai/gpt-oss-120b");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).model).toBe("openai/gpt-oss-20b");
  });

  it("renvoie des questions vérifiées, sans coût", async () => {
    vi.stubEnv("MISTRAL_API_KEY", "cle-de-test");
    const fetchMock = vi.fn().mockResolvedValue(reply('{"questions":[{"prompt":"Q1","points":1}]}'));
    vi.stubGlobal("fetch", fetchMock);
    const r = await mistralProvider.generate(req);
    expect(r.data.questions[0].prompt).toBe("Q1");
    expect(r.costMicroUsd).toBe(0);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.mistral.ai/v1/chat/completions");
    const body = JSON.parse(init.body);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages[0].content).toContain("schéma JSON");
    expect(init.headers.Authorization).toBe("Bearer cle-de-test");
  });

  it("redemande une fois si le format est faux", async () => {
    vi.stubEnv("GROQ_API_KEY", "cle-de-test");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply('{"questions":[{"prompt":"Q1","points":"un"}]}'))
      .mockResolvedValueOnce(reply('{"questions":[{"prompt":"Q1","points":1}]}'));
    vi.stubGlobal("fetch", fetchMock);
    const r = await groqProvider.generate(req);
    expect(r.data.questions[0].points).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).messages[1].content).toContain("ne respectait pas le format");
  });

  it("lit le délai demandé avant de réessayer", () => {
    expect(retryDelayMs("2", "")).toBe(2500);
    expect(retryDelayMs(null, "Please try again in 10.9125s. Need more tokens?")).toBe(11413);
    expect(retryDelayMs(null, "Please try again in 1m2.5s")).toBe(63000);
    expect(retryDelayMs(null, "rate limit")).toBeNull();
  });

  it("patiente et réessaie quand la limite par minute est atteinte", async () => {
    vi.stubEnv("GROQ_API_KEY", "cle-de-test");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":{"message":"Rate limit reached. Please try again in 0.01s."}}', { status: 429 }))
      .mockResolvedValueOnce(reply('{"questions":[{"prompt":"Q1","points":1}]}'));
    vi.stubGlobal("fetch", fetchMock);
    const r = await groqProvider.generate(req);
    expect(r.data.questions).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("signale une erreur du service (quota, clé refusée…)", async () => {
    vi.stubEnv("GROQ_API_KEY", "cle-de-test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("rate limit", { status: 429 })));
    await expect(groqProvider.generate(req)).rejects.toThrow(/429/);
  });
});
