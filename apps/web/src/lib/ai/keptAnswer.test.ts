import { describe, expect, it } from "vitest";
import { keepAnswer, takeAnswer } from "./keptAnswer.ts";

function tab(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
  };
}

describe("an AI's answer, kept across a reload", () => {
  it("is given back once, as it was", () => {
    const storage = tab();
    keepAnswer(storage, "flowchart TD\n A[by hand]-->B\n");
    expect(takeAnswer(storage)).toBe("flowchart TD\n A[by hand]-->B\n");
    expect(takeAnswer(storage), "the dialog is empty the next time, as ever").toBe("");
  });

  it("is nothing where nothing can be kept", () => {
    const refuse = (): never => {
      throw new DOMException("blocked", "SecurityError");
    };
    const refusing = { getItem: refuse, setItem: refuse, removeItem: refuse };
    for (const storage of [null, refusing]) {
      expect(() => keepAnswer(storage, "x")).not.toThrow();
      expect(takeAnswer(storage)).toBe("");
    }
  });
});
