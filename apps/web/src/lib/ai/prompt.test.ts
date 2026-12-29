import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawElementSchema, osidrawFileSchema } from "@drawnosaurus/contract";
import { GUIDE as LINK_GUIDE } from "@hydrawn/ai-link";
import { replyElements } from "./place.ts";
import { GUIDE_PATH, TERMINAL_AGENTS, aiPrompt } from "./prompt.ts";
import { SKETCH_TYPE, readAiReply, unfence } from "./reply.ts";

/** The guide as the site serves it. */
const GUIDE = readFileSync(new URL(`../../../static${GUIDE_PATH}`, import.meta.url), "utf8");

/** Every fenced example in a text, outermost fences first (the guide nests them). */
function examples(text: string): string[] {
  return [...text.matchAll(/^````\n([\s\S]*?)\n````$/gm)].map((match) => match[1]!);
}

describe("the AI guide", () => {
  it("is served where the prompt says it is, and the prompt names no link where it is not", () => {
    expect(GUIDE).toContain("# Drawing on Hydrawn");
    expect(aiPrompt("https://example.test/ai-guide.md")).toContain(
      "read the full guide first: https://example.test/ai-guide.md",
    );
    expect(aiPrompt(null)).not.toMatch(/guide/i);
    expect(aiPrompt(null)).toContain("Answer with ONE code block");
  });

  it("has examples, and every one of them is a reply the board places", async () => {
    const all = examples(GUIDE);
    expect(all.length).toBeGreaterThanOrEqual(3);
    for (const example of all) {
      const reply = readAiReply(example);
      expect(reply.kind, example).toMatch(/^(mermaid|sketch|scene)$/);
      if (reply.kind !== "sketch") continue;
      const elements = await replyElements(reply, { mermaid: async () => [] });
      expect(elements.length).toBeGreaterThan(0);
      for (const element of elements) {
        expect(drawElementSchema.safeParse(element).success, JSON.stringify(element)).toBe(true);
      }
    }
  });

  it("keeps its scenes example's scenes in the order it tells an AI they play", async () => {
    const scenes = examples(GUIDE).find((example) => example.includes('"frame"'))!;
    const reply = readAiReply(scenes);
    const elements = await replyElements(reply, { mermaid: async () => [] });
    expect(elements.filter((e) => e.type === "frame").map((e) => e.name)).toEqual([
      "1. The problem",
      "2. The idea",
    ]);
  });

  it("names the envelope the reader looks for, as the prompt does", () => {
    expect(GUIDE).toContain(`"type": "${SKETCH_TYPE}"`);
    expect(aiPrompt("x")).toContain(`"type":"${SKETCH_TYPE}"`);
  });
});

/** The whole documents a guide shows: each fenced block that says it is one. */
function documents(text: string): string[] {
  return [...text.matchAll(/```json\n([\s\S]*?)\n```/g)]
    .map((match) => match[1]!)
    .filter((block) => block.includes('"osidraw"'));
}

describe("what the guides say of a drawing that moves", () => {
  // The words an AI has to be told, or it cannot write them: each is a field or a value of
  // the contract, and a guide that leaves one out leaves an AI unable to say it.
  const WORDS = [
    "joint",
    "acts",
    "actsEvery",
    "offset",
    "talk",
    "blink",
    "scratch",
    "loose",
    "clockwise",
  ];

  for (const [name, guide] of [
    ["static/ai-guide.md", GUIDE],
    ["packages/ai-link/src/guide.ts", LINK_GUIDE],
  ] as const) {
    it(`${name} names every one of them`, () => {
      for (const word of WORDS) expect(guide, word).toContain(word);
    });

    it(`${name} says what a scene itself may carry, and that its voice is not an AI's to write`, () => {
      for (const word of ['"hold"', '"transition"', '"note"', '"target"', '"voice"']) {
        expect(guide, word).toContain(word);
      }
      // A document rewritten whole without a frame's sound is a narration lost.
      expect(guide).toMatch(/leave a frame's `sound` and its\s+`scene.voice` exactly as they were/);
    });

    it(`${name} shows a two-piece arm as a document the board places with nothing lost`, async () => {
      const shown = documents(guide);
      expect(shown.length, "one whole document").toBe(1);
      const reply = readAiReply(shown[0]!);
      expect(reply.kind).toBe("scene");
      const elements = await replyElements(reply, { mermaid: async () => [] });
      // Through the contract, as a saved board goes: what it does not know it drops, and
      // an arm whose pin was dropped is two loose lines.
      const file = JSON.parse(shown[0]!) as { elements: unknown[] };
      expect(osidrawFileSchema.parse(file).elements).toEqual(file.elements);
      expect(elements).toEqual(file.elements);

      const by = new Map(elements.map((element) => [element.id, element]));
      const pinned = elements.filter((element) => element.joint?.to !== undefined);
      expect(pinned.length, "the upper arm on the body, the forearm on the upper arm").toBe(2);
      // A chain: each is pinned to something in the document, and the forearm to a thing
      // that is itself pinned.
      for (const part of pinned) expect(by.has(part.joint!.to!), part.id).toBe(true);
      const fore = pinned.find((part) => by.get(part.joint!.to!)!.joint?.to !== undefined)!;
      expect(fore, "a part pinned to a pinned part").toBeDefined();
      // Everything of it is in the one scene: nothing moves outside one.
      const scene = elements.find((element) => element.type === "frame")!;
      for (const part of pinned) expect(part.frameId, part.id).toBe(scene.id);
      // And both parts do something once: the arm rises.
      for (const part of pinned) expect(part.acts?.length, part.id).toBeGreaterThan(0);
      expect(fore.motion?.[0]?.kind, "the hand waves").toBe("swing");
    });
  }

  it("is the same document in both guides", () => {
    expect(JSON.parse(documents(LINK_GUIDE)[0]!)).toEqual(JSON.parse(documents(GUIDE)[0]!));
  });
});

describe("the prompt", () => {
  it("shows shapes the reader accepts: its own inline examples place", async () => {
    const prompt = aiPrompt("x");
    const inline = [...prompt.matchAll(/^\s*- [^:]+: (\{.*\})$/gm)].map((match) => match[1]!);
    expect(inline.length).toBeGreaterThanOrEqual(4);
    const shapes = inline.map((json) => JSON.parse(json) as { type: string });
    const sketch = JSON.stringify({ type: SKETCH_TYPE, elements: shapes });
    const reply = readAiReply(sketch);
    expect(reply.kind).toBe("sketch");
    const elements = await replyElements(reply, { mermaid: async () => [] });
    expect(elements.some((element) => element.type === "arrow")).toBe(true);
    expect(elements.some((element) => element.type === "frame")).toBe(true);
  });

  it("ends where the person starts typing", () => {
    expect(aiPrompt("x").trimEnd().endsWith("What I want you to draw:")).toBe(true);
    expect(unfence(aiPrompt("x"))).toBe(aiPrompt("x").trim());
  });
});

describe("the terminal agents", () => {
  it("each have a one-line install, a command and a page of their own", () => {
    expect(TERMINAL_AGENTS.length).toBeGreaterThanOrEqual(3);
    for (const agent of TERMINAL_AGENTS) {
      expect(agent.install).toMatch(/^npm install -g @[\w-]+\/[\w-]+$/);
      expect(agent.run).toMatch(/^[a-z]+$/);
      expect(agent.docs).toMatch(/^https:\/\//);
      expect(agent.docs.endsWith(agent.install.split(" ").at(-1)!)).toBe(true);
    }
  });
});
