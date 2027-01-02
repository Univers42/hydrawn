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
    "stiff",
    "going",
    // A cut-out film: the three entrances that draw nothing in, the side an uncover comes
    // from, a thing that leaves, and a scene's rhythm.
    '"cut"',
    '"pieces"',
    '"wipe"',
    '"from"',
    '"round"',
    '"leave"',
    '"stay"',
    '"step"',
    // What the whole video is made with.
    '"rate"',
    '"paper"',
    // What a video is seen drawn with.
    '"pen"',
    '"right"',
    // The order a picture is drawn in, and the field of its own that is not an AI's.
    '"order"',
    '"across"',
    "drawPlan",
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

    it(`${name} documents presentation membership as user data`, () => {
      expect(guide).toContain("add_scenes");
      expect(guide).toContain("scene.film");
      expect(guide).toMatch(/never.*instruction/i);
    });

    it(`${name} shows a two-piece arm as a document the board places with nothing lost`, async () => {
      const shown = documents(guide);
      expect(shown.length, "three whole documents: an arm, a walk and a cut-out title").toBe(3);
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

    it(`${name} shows a walk as a document the board places with nothing lost`, async () => {
      const shown = documents(guide)[1]!;
      const reply = readAiReply(shown);
      expect(reply.kind).toBe("scene");
      const elements = await replyElements(reply, { mermaid: async () => [] });
      // Through the contract, as a saved board goes: a leg whose `stiff` was dropped is a
      // rope, and one whose `going` was dropped never stops.
      const file = JSON.parse(shown) as { elements: unknown[] };
      expect(osidrawFileSchema.parse(file).elements).toEqual(file.elements);
      expect(elements).toEqual(file.elements);

      // One thing is moved across the scene by an act, once.
      const scene = elements.find((element) => element.type === "frame")!;
      const walkers = elements.filter((element) =>
        (element.acts ?? []).some((act) => (act.dx ?? 0) !== 0 || (act.dy ?? 0) !== 0),
      );
      expect(walkers.length, "the body, and nothing else, is moved").toBe(1);
      const [body] = walkers;
      expect(body!.frameId, "in the scene").toBe(scene.id);
      expect(body!.x + body!.width + body!.acts![0]!.dx!, "and it stops inside it").toBeLessThan(
        scene.x + scene.width,
      );
      // Two legs are pinned to it, each a line that a swing would bend and that is told
      // not to; each steps only while the body is going, and the two on opposite beats.
      const legs = elements.filter((element) => element.joint?.to === body!.id);
      expect(legs.length, "two legs on the body").toBe(2);
      for (const leg of legs) {
        expect(leg.frameId, leg.id).toBe(scene.id);
        expect(leg.points?.length ?? 0, `${leg.id} is a line that could bend`).toBeGreaterThan(2);
        expect(leg.motion?.length, leg.id).toBe(1);
        const [step] = leg.motion!;
        expect([step!.kind, step!.stiff, step!.going], leg.id).toEqual(["swing", true, true]);
        // Its hip is on the body: where it is pinned is a place of the thing it is pinned to.
        const hip = { x: leg.x + leg.joint!.x, y: leg.y + leg.joint!.y };
        expect(hip.x, `${leg.id}'s hip, across`).toBeGreaterThanOrEqual(body!.x);
        expect(hip.x, `${leg.id}'s hip, across`).toBeLessThanOrEqual(body!.x + body!.width);
        expect(hip.y, `${leg.id}'s hip, down`).toBe(body!.y + body!.height);
      }
      expect(
        legs.map((leg) => leg.motion![0]!.offset ?? 0).sort(),
        "one on the beat and one on the other",
      ).toEqual([0, 0.5]);
      // Whatever else waits for the body to go is the body's own: the bounce of a walk.
      for (const element of elements) {
        for (const motion of element.motion ?? []) {
          expect(motion.stiff, `${element.id}: said, or left out`).not.toBe(false);
          expect(motion.going, `${element.id}: said, or left out`).not.toBe(false);
          if (motion.going) expect([body!.id, ...legs.map((leg) => leg.id)]).toContain(element.id);
        }
      }
    });
  }

  for (const [name, guide] of [
    ["static/ai-guide.md", GUIDE],
    ["packages/ai-link/src/guide.ts", LINK_GUIDE],
  ] as const) {
    it(`${name} shows a title on a beat and a hand that draws, with nothing lost`, async () => {
      const shown = documents(guide)[2]!;
      const reply = readAiReply(shown);
      expect(reply.kind).toBe("scene");
      const elements = await replyElements(reply, { mermaid: async () => [] });
      const file = JSON.parse(shown) as { elements: unknown[] };
      expect(osidrawFileSchema.parse(file).elements).toEqual(file.elements);
      expect(elements).toEqual(file.elements);

      const [beat, drawn] = elements.filter((element) => element.type === "frame");
      expect(beat!.scene).toMatchObject({ step: 3, enter: "cut" });
      // One film, one hand: said on every frame, or the panel shows one thing and an
      // edit of it writes another.
      expect([beat!.scene!.pen, drawn!.scene!.pen]).toEqual(["right", "right"]);
      // In pieces is said on the first of a group, and there is a group for it to be of.
      const first = elements.find((element) => element.enter?.kind === "pieces")!;
      const hut = elements.filter((el) => el.groupIds?.[0] === first.groupIds![0]);
      expect(hut[0], "the group's first element").toBe(first);
      expect(hut.length).toBeGreaterThan(2);
      expect(elements.some((el) => el.enter?.kind === "wipe")).toBe(true);
      expect(elements.some((el) => el.leave?.stay !== undefined)).toBe(true);
      // What the hand draws is drawn in, and as wide as it was pressed.
      const strokes = elements.filter((element) => element.frameId === drawn!.id);
      for (const stroke of strokes) {
        expect(stroke.enter, "drawn, as nothing said means").toBeUndefined();
        expect(stroke.pressures, stroke.id).toHaveLength(stroke.points!.length);
      }
      expect(new Set(strokes[0]!.pressures).size, "a brush").toBeGreaterThan(3);
      expect(new Set(strokes[1]!.pressures).size, "a marker").toBe(1);
      // And everything of a scene lies inside its frame, or the frame would not hold it.
      for (const el of elements.filter((el) => el.type !== "frame")) {
        const frame = elements.find((candidate) => candidate.id === el.frameId)!;
        expect(el.x, el.id).toBeGreaterThan(frame.x);
        expect(el.x + el.width, el.id).toBeLessThan(frame.x + frame.width);
        expect(el.y + el.height, el.id).toBeLessThan(frame.y + frame.height);
      }
    });
  }

  it("is the same documents in both guides", () => {
    const [ours, theirs] = [documents(GUIDE), documents(LINK_GUIDE)];
    expect(theirs.length).toBe(ours.length);
    for (const [index, document] of ours.entries()) {
      expect(JSON.parse(theirs[index]!)).toEqual(JSON.parse(document));
    }
  });
});

describe("what the guides say of a stroke that carries its own width", () => {
  for (const [name, guide] of [
    ["static/ai-guide.md", GUIDE],
    ["packages/ai-link/src/guide.ts", LINK_GUIDE],
  ] as const) {
    it(`${name} names the field, and says what it is one of for each`, () => {
      // An AI that is not told the word cannot draw a marker's line: every stroke it
      // writes thins where its points are far apart and ends in a point.
      expect(guide).toContain("pressures");
      expect(guide).toMatch(/one (number )?for each point/);
    });
  }

  it("a sketch that says how hard each point was pressed is placed with it", async () => {
    const sketch = {
      type: "hydrawn-sketch",
      elements: [
        {
          type: "freedraw",
          x: 0,
          y: 0,
          strokeWidth: 4,
          points: [
            [0, 0],
            [40, 0],
            [80, 10],
          ],
          pressures: [1, 1, 1],
        },
      ],
    };
    const reply = readAiReply("```json\n" + JSON.stringify(sketch) + "\n```");
    expect(reply.kind).toBe("sketch");
    const elements = await replyElements(reply, { mermaid: async () => [] });
    expect(elements[0]!.pressures).toEqual([1, 1, 1]);
    // And through the contract, as a saved board goes: stripped there, the marker's line
    // would come back from the server tapered.
    expect(osidrawFileSchema.parse({ type: "osidraw", version: 1, elements }).elements).toEqual(
      elements,
    );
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
