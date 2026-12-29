import { describe, expect, it } from "vitest";
import {
  ANSWERS_KEY,
  DRAFT_KEY,
  VIDEO_QUESTIONS,
  keepAnswers,
  keepDraft,
  proposedAnswers,
  readAnswers,
  readDraft,
} from "./newVideo.ts";
import { VIDEO_WORDS_EN, VIDEO_WORDS_FR } from "./words.ts";

function store(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial));
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
}

describe("what New video asks", () => {
  it("asks for a shape first, and proposes one of each question's own answers", () => {
    expect(VIDEO_QUESTIONS[0]?.id).toBe("shape");
    expect(VIDEO_QUESTIONS[0]?.options).toEqual(["landscape", "vertical", "square"]);
    for (const question of VIDEO_QUESTIONS) {
      expect(question.options as readonly string[]).toContain(question.proposed);
    }
    expect(proposedAnswers()).toEqual({ shape: "landscape", split: "sentence" });
  });

  it("has a word, in both languages, for every question and every answer", () => {
    for (const words of [VIDEO_WORDS_EN, VIDEO_WORDS_FR]) {
      const named: Record<string, Record<string, string>> = {
        shape: words.newVideo.shapes,
        split: words.newVideo.splits,
      };
      for (const question of VIDEO_QUESTIONS) {
        expect(words.newVideo[question.id], question.id).toBeTruthy();
        for (const option of question.options) {
          expect(named[question.id]?.[option], `${question.id}: ${option}`).toBeTruthy();
        }
      }
    }
  });

  it("remembers the last answers, and only the ones that are still answers", () => {
    const storage = store();
    keepAnswers(storage, { shape: "vertical", split: "line" });
    expect(readAnswers(storage)).toEqual({ shape: "vertical", split: "line" });

    expect(
      readAnswers(store({ [ANSWERS_KEY]: '{"shape":"round","split":"line","look":"cut"}' })),
    ).toEqual({ shape: "landscape", split: "line" });
    for (const kept of ["not json", "null", "[]", '"vertical"']) {
      expect(readAnswers(store({ [ANSWERS_KEY]: kept })), kept).toEqual(proposedAnswers());
    }
    expect(readAnswers(null)).toEqual(proposedAnswers());
  });

  it("keeps the script being written, and nothing once there is none", () => {
    const storage = store();
    keepDraft(storage, "Une phrase.");
    expect(readDraft(storage)).toBe("Une phrase.");
    keepDraft(storage, "   ");
    expect(storage.kept.has(DRAFT_KEY)).toBe(false);
    expect(readDraft(storage)).toBe("");
    expect(readDraft(undefined)).toBe("");
  });

  it("is never stopped by a store that refuses", () => {
    const refusing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readAnswers(refusing)).toEqual(proposedAnswers());
    expect(readDraft(refusing)).toBe("");
    expect(() => keepAnswers(refusing, proposedAnswers())).not.toThrow();
    expect(() => keepDraft(refusing, "x")).not.toThrow();
    expect(() => keepDraft(refusing, "")).not.toThrow();
  });
});

describe("the words", () => {
  it("say a scene from scenes, and write seconds as each language does", () => {
    expect(VIDEO_WORDS_EN.newVideo.summary(1, "0:02")).toBe("1 scene, about 0:02");
    expect(VIDEO_WORDS_EN.newVideo.summary(7, "0:25")).toBe("7 scenes, about 0:25");
    expect(VIDEO_WORDS_FR.newVideo.summary(7, "0:25")).toBe("7 scènes, environ 0:25");
    expect(VIDEO_WORDS_EN.script.total(7, "0:25")).toBe("7 scenes, 0:25 in all");
    // The Script section's badge is not named as the Scenes list's button is.
    for (const words of [VIDEO_WORDS_EN, VIDEO_WORDS_FR]) {
      expect(words.script.visit(1, "Intro").toLowerCase()).not.toContain("scene 1: intro");
    }
    expect(VIDEO_WORDS_EN.seconds(2.44)).toBe("2.4 s");
    expect(VIDEO_WORDS_FR.seconds(2.44)).toBe("2,4 s");
    expect(VIDEO_WORDS_EN.seconds(12)).toBe("12.0 s");
  });

  it("are the same set in French as in English, down to every row", () => {
    const shape = (value: unknown): unknown =>
      typeof value === "object" && value !== null
        ? Object.fromEntries(
            Object.entries(value as Record<string, unknown>)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, inner]) => [key, shape(inner)]),
          )
        : typeof value;
    expect(shape(VIDEO_WORDS_FR)).toEqual(shape(VIDEO_WORDS_EN));
  });
});
