import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawElementSchema } from "@drawnosaurus/contract";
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
      expect(reply.kind, example).toMatch(/^(mermaid|sketch)$/);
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
