import { describe, expect, it } from "vitest";
import { SKETCH_TYPE, readAiReply, unfence } from "./reply.ts";

describe("unfence", () => {
  it("takes the code out of the fence an assistant wraps it in", () => {
    expect(unfence('Here you go:\n```json\n{"a":1}\n```\nEnjoy!')).toBe('{"a":1}');
    expect(unfence("```mermaid\nflowchart TD\n A-->B\n```")).toBe("flowchart TD\n A-->B");
    expect(unfence("~~~\nplain\n~~~")).toBe("plain");
  });

  it("takes the largest block when a reply has several", () => {
    const reply =
      "```sh\nnpm i\n```\nthen\n```json\n" + '{"type":"hydrawn-sketch","elements":[]}\n```';
    expect(unfence(reply)).toBe('{"type":"hydrawn-sketch","elements":[]}');
  });

  it.each([
    ["a longer fence", "````\na\n````", "a"],
    ["a fence closed on the code's own line", "```\na```", "a"],
    ["nothing in the fence", "before\n```\n```\nafter", ""],
    ["an empty line in the fence", "before\n```\n\n```\nafter", ""],
    ["the other fence inside it", "```\na\n~~~\nb\n```", "a\n~~~\nb"],
    ["a fence nobody closed", "```json\n{}", "```json\n{}"],
    ["one nobody closed, and one of the other kind", "```\nx\n~~~\ny\n~~~", "y"],
    ["code in a sentence", "use ```x``` here", "use ```x``` here"],
    ["code in a sentence, and a line after it", "```a``` b\ncode\n```", "code"],
    ["a line that ends as Windows ends it", "```\r\na\r\n```", "a"],
    ["blank lines round the code", "```\n\n a\n\n```", "a"],
    ["two of a length: the first", "```\na\n```\n```\nb\n```", "a"],
  ])("reads %s", (_what, reply, code) => {
    expect(unfence(reply)).toBe(code);
  });

  it.each([
    ["backticks and nothing else", "`".repeat(50_000)],
    ["backticks, and one line more", `${"`".repeat(50_000)}\n`],
    ["fences of both kinds, none closed after the first", `\`\`\`\n${"~~~ ".repeat(25_000)}`],
    [
      "fences nobody closed, and a long text of shorter ones",
      `${"~~~ ".repeat(25_000)}\n${"~~ ".repeat(50_000)}`,
    ],
  ])("reads a hostile reply at once: %s", (_what, reply) => {
    const began = performance.now();
    unfence(reply);
    expect(performance.now() - began, "milliseconds").toBeLessThan(250);
  });

  it("leaves a reply with no fence as it is, trimmed", () => {
    expect(unfence("  flowchart TD\n A-->B \n")).toBe("flowchart TD\n A-->B");
  });
});

describe("readAiReply", () => {
  it("reads a Mermaid definition, fenced or bare", () => {
    expect(readAiReply("flowchart TD\n A-->B")).toEqual({
      kind: "mermaid",
      definition: "flowchart TD\n A-->B",
    });
    expect(readAiReply("Sure!\n```mermaid\nsequenceDiagram\n A->>B: hi\n```").kind).toBe("mermaid");
  });

  it("reads a sketch: the envelope, or a bare list of shapes", () => {
    const shapes = [{ type: "rectangle", id: "a", x: 0, y: 0, width: 100, height: 60 }];
    expect(readAiReply(JSON.stringify({ type: SKETCH_TYPE, elements: shapes }))).toEqual({
      kind: "sketch",
      sketch: { elements: shapes },
    });
    expect(readAiReply(JSON.stringify(shapes))).toEqual({
      kind: "sketch",
      sketch: { elements: shapes },
    });
  });

  it("reads a whole scene document as the scene it is", () => {
    const scene = JSON.stringify({ type: "osidraw", version: 1, elements: [] });
    expect(readAiReply("```json\n" + scene + "\n```")).toEqual({ kind: "scene", json: scene });
  });

  it("says what is wrong in words she can pass back to the AI", () => {
    expect(readAiReply("   ")).toEqual({ kind: "empty" });
    expect(readAiReply("I cannot draw that, sorry.")).toMatchObject({
      kind: "unknown",
      why: expect.stringMatching(/neither a Mermaid diagram nor/i),
    });
    expect(readAiReply('{"type":"hydrawn-sketch","elements":[')).toMatchObject({
      kind: "unknown",
      why: expect.stringMatching(/cut off|not complete|valid JSON/i),
    });
    expect(readAiReply('{"type":"something-else"}')).toMatchObject({
      kind: "unknown",
      why: expect.stringMatching(/hydrawn-sketch/),
    });
    expect(readAiReply('{"type":"hydrawn-sketch","elements":"none"}')).toMatchObject({
      kind: "unknown",
      why: expect.stringMatching(/list of shapes/i),
    });
    expect(readAiReply('[{"type":"rectangle"}, 7]')).toMatchObject({
      kind: "unknown",
      why: expect.stringMatching(/shape 2/i),
    });
  });

  it("refuses a sketch too large to be a drawing", () => {
    const many = Array.from({ length: 5001 }, (_, i) => ({ type: "rectangle", id: `r${i}` }));
    expect(readAiReply(JSON.stringify(many))).toMatchObject({
      kind: "unknown",
      why: expect.stringMatching(/5,000/),
    });
  });
});
