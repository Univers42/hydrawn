import { describe, expect, it } from "vitest";
import {
  WELCOME_WORDS_EN,
  WELCOME_WORDS_FR,
  welcomeVisible,
  type WelcomeState,
} from "./welcomeHints.ts";

const empty: WelcomeState = {
  ready: true,
  touched: false,
  emptyScene: true,
  tool: "select",
  zenMode: false,
  presenting: false,
};

describe("welcomeVisible — `App.tsx@1118751f:2511-2518`", () => {
  it("greets an empty board with the selection tool in hand", () => {
    expect(welcomeVisible(empty)).toBe(true);
  });

  it("is not shown before the board has loaded", () => {
    expect(welcomeVisible({ ...empty, ready: false })).toBe(false);
  });

  it("goes as soon as a tool is picked, and comes back with the selection tool", () => {
    expect(welcomeVisible({ ...empty, tool: "rectangle" })).toBe(false);
    expect(welcomeVisible({ ...empty, tool: "select" })).toBe(true);
  });

  it("goes for good once anything is drawn, even if it is erased again", () => {
    expect(welcomeVisible({ ...empty, touched: true })).toBe(false);
  });

  it("is never shown on a board that already has a drawing", () => {
    expect(welcomeVisible({ ...empty, emptyScene: false })).toBe(false);
  });

  it("is not shown in zen mode, nor while presenting", () => {
    expect(welcomeVisible({ ...empty, zenMode: true })).toBe(false);
    expect(welcomeVisible({ ...empty, presenting: true })).toBe(false);
  });
});

describe("what the welcome says", () => {
  /** Every sentence of a language, the two halves round the key as one. */
  const sentences = (words: typeof WELCOME_WORDS_EN): string[] => [
    words.what,
    words.menu,
    words.tools,
    words.help,
    words.draw,
    words.write.mouse,
    words.write.touch,
    `${words.move.mouse.before}⌘${words.move.mouse.after}`,
    words.move.touch,
    words.share,
  ];

  it("keeps the English a browser test reads off an empty board", () => {
    // `e2e/welcome.spec.ts`, word for word.
    expect(WELCOME_WORDS_EN.tools).toBe("Pick a tool & start drawing!");
    expect(WELCOME_WORDS_EN.help).toBe("Shortcuts & help");
    expect(WELCOME_WORDS_EN.write.mouse).toBe("Double-click anywhere to write");
  });

  it("says what Hydrawn is in the words it already had for it", () => {
    // `lib/ai/prompt.ts` and `static/llms.txt`: "a hand-drawn style whiteboard".
    expect(WELCOME_WORDS_EN.what).toBe("A hand-drawn style whiteboard");
  });

  for (const [language, words] of [
    ["English", WELCOME_WORDS_EN],
    ["French", WELCOME_WORDS_FR],
  ] as const) {
    it(`has every sentence, in ${language}`, () => {
      for (const sentence of sentences(words)) expect(sentence.trim()).not.toBe("");
    });

    it(`speaks of a mouse to a mouse and of fingers to a finger, in ${language}`, () => {
      const ofMouse = /click|clic|scroll|défil|molette|ctrl|⌘/i;
      const ofFingers = /tap|touch|pinch|pinc|finger|doigt/i;
      const { write, move } = words;
      for (const said of [write.touch, move.touch]) {
        expect(said).not.toMatch(ofMouse);
        expect(said).toMatch(ofFingers);
      }
      for (const said of [write.mouse, move.mouse.before, move.mouse.after]) {
        expect(said).not.toMatch(ofFingers);
      }
    });

    it(`leaves room round the key that zooms, in ${language}`, () => {
      // The key is drawn between the two halves: a half that ran into it would read as one word.
      const { before, after } = words.move.mouse;
      expect(before).toMatch(/\s$/);
      expect(after).toMatch(/^\s/);
    });
  }

  it("is said in French and not in English again", () => {
    const english = sentences(WELCOME_WORDS_EN);
    sentences(WELCOME_WORDS_FR).forEach((sentence, at) => {
      expect(sentence).not.toBe(english[at]);
    });
  });
});
