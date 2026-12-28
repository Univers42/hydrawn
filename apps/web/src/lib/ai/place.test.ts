import { describe, expect, it } from "vitest";
import type { DrawElementDto } from "@drawnosaurus/contract";
import { drawElementSchema } from "@drawnosaurus/contract";
import { readAiReply } from "./reply.ts";
import { replyElements, sketchElements } from "./place.ts";

const STORY = {
  type: "hydrawn-sketch",
  elements: [
    { type: "frame", name: "1. Problem", children: ["sad", "why"] },
    { type: "frame", name: "2. Idea", children: ["bulb"] },
    { type: "frame", name: "3. Result", children: ["happy"] },
    { type: "ellipse", id: "sad", x: 0, y: 0, width: 160, height: 160, label: { text: "Stuck" } },
    { type: "text", id: "why", x: 200, y: 60, text: "Too many tools", fontSize: 28 },
    {
      type: "rectangle",
      id: "bulb",
      x: 900,
      y: 0,
      width: 220,
      height: 120,
      label: { text: "One board" },
    },
    {
      type: "ellipse",
      id: "happy",
      x: 1800,
      y: 0,
      width: 160,
      height: 160,
      label: { text: "Done" },
    },
    { type: "arrow", x: 160, y: 80, start: { id: "sad" }, end: { id: "bulb" } },
  ],
};

const byName = (elements: DrawElementDto[], name: string) =>
  elements.find((element) => element.type === "frame" && element.name === name)!;

describe("sketchElements", () => {
  const elements = sketchElements({ elements: STORY.elements });

  it("makes elements the contract accepts, every one", () => {
    for (const element of elements) {
      expect(drawElementSchema.safeParse(element).success, JSON.stringify(element)).toBe(true);
    }
  });

  it("keeps the scenes in the order the sketch lists them, under what they hold", () => {
    const frames = elements.filter((element) => element.type === "frame");
    expect(frames.map((frame) => frame.name)).toEqual(["1. Problem", "2. Idea", "3. Result"]);
    // Array position is z-order, and the order an unplaced frame is presented in.
    expect(elements.slice(0, 3).every((element) => element.type === "frame")).toBe(true);
  });

  it("puts each shape, and its label, in the scene that lists it", () => {
    const idea = byName(elements, "2. Idea");
    const bulb = elements.find((element) => element.type === "rectangle")!;
    const label = elements.find((element) => element.containerId === bulb.id)!;
    expect(bulb.frameId).toBe(idea.id);
    expect(label.frameId).toBe(idea.id);
    expect(label.text).toBe("One board");
  });

  it("binds an arrow to the shapes it names, so the engine routes it", () => {
    const arrow = elements.find((element) => element.type === "arrow")!;
    const sad = elements.find((element) => element.type === "ellipse")!;
    const bulb = elements.find((element) => element.type === "rectangle")!;
    expect(arrow.startBinding).toBe(sad.id);
    expect(arrow.endBinding).toBe(bulb.id);
  });
});

describe("replyElements", () => {
  it("places a sketch reply", async () => {
    const reply = readAiReply(JSON.stringify(STORY));
    const placed = await replyElements(reply, { mermaid: async () => [] });
    expect(placed.filter((element) => element.type === "frame")).toHaveLength(3);
  });

  it("hands a Mermaid reply to the Mermaid import", async () => {
    const marker = [{ id: "from-mermaid" }] as unknown as DrawElementDto[];
    const reply = readAiReply("flowchart TD\n A-->B");
    const placed = await replyElements(reply, {
      mermaid: async (definition) => {
        expect(definition).toBe("flowchart TD\n A-->B");
        return marker;
      },
    });
    expect(placed).toBe(marker);
  });

  it("reads a scene reply's own elements, and refuses one that has none it can read", async () => {
    const scene = { type: "osidraw", version: 1, elements: [{ id: "a", type: "rectangle" }] };
    const placed = await replyElements(readAiReply(JSON.stringify(scene)), {
      mermaid: async () => [],
    });
    expect(placed).toEqual(scene.elements);
    await expect(
      replyElements({ kind: "scene", json: '{"type":"osidraw"}' }, { mermaid: async () => [] }),
    ).rejects.toThrow(/no elements/i);
  });

  it("says so when a sketch has nothing that can be placed", async () => {
    const reply = readAiReply('[{"type":"hologram"}]');
    await expect(replyElements(reply, { mermaid: async () => [] })).rejects.toThrow(/hologram/);
    await expect(
      replyElements({ kind: "sketch", sketch: { elements: [] } }, { mermaid: async () => [] }),
    ).rejects.toThrow(/empty/i);
  });
});
