import { looksLikeMermaid } from "../mermaid/importMermaid.ts";
import type { Skeleton, SkeletonResult } from "../mermaid/skeleton.ts";

/**
 * What an AI answered, read as something the board can place.
 *
 * There is no AI in this app and no server to run one on (`mode.ts`): a person asks the AI
 * of their choice, in a browser tab or a terminal, and brings the answer here. This is
 * the reader of that answer. It accepts the three things the guide asks an AI for
 * (`static/ai-guide.md`), most forgiving first:
 *
 * - a **Mermaid** definition, which the existing import turns into shapes;
 * - a **sketch**: shapes with a `label`, arrows whose `start`/`end` name the shape they
 *   leave and reach, frames listing their `children`. It is the skeleton the Mermaid
 *   import already converts (`mermaid/skeleton.ts`) and the format Excalidraw's own
 *   `convertToExcalidrawElements` takes, which is why an AI writes it well: no ids to
 *   keep consistent, no text to measure, no versions to invent;
 * - a whole **scene** document, `{"type":"osidraw"}`, for an AI that was handed one to edit.
 *
 * Nothing is placed here. This says what the reply is, or why it is none of the three —
 * in words a person can paste back to the AI.
 */

export const SKETCH_TYPE = "hydrawn-sketch";

/** More shapes than this is not a drawing an AI meant; it is a loop that did not end. */
export const MAX_SKETCH_ELEMENTS = 5000;

export type AiReply =
  | { kind: "empty" }
  | { kind: "mermaid"; definition: string }
  | { kind: "sketch"; sketch: SkeletonResult }
  | { kind: "scene"; json: string }
  | { kind: "unknown"; why: string };

/**
 * What is inside each fence of `reply`, in order: from the line after three backticks, or
 * three tildes, to the next three of the same.
 *
 * By hand and not by one expression: a reply is pasted from anywhere, and one of 50,000
 * backticks held the page for a second. No part is read twice here — a mark that nothing
 * closes is the last of its kind that is looked for.
 */
function fenced(reply: string): string[] {
  const blocks: string[] = [];
  const unclosed = new Set<string>();
  const marks = /```|~~~/g;
  for (let open = marks.exec(reply); open; open = marks.exec(reply)) {
    const mark = open[0];
    const lineEnd = unclosed.has(mark) ? -1 : reply.indexOf("\n", marks.lastIndex);
    const close = lineEnd < 0 ? -1 : reply.indexOf(mark, lineEnd + 1);
    if (close < 0) {
      unclosed.add(mark);
      // A longer run of the same mark holds others, one character on.
      marks.lastIndex = open.index + 1;
      continue;
    }
    // The line break before the closing mark is the fence's, where there is one.
    const end = close > lineEnd + 1 && reply[close - 1] === "\n" ? close - 1 : close;
    blocks.push(reply.slice(lineEnd + 1, end));
    marks.lastIndex = close + mark.length;
  }
  return blocks;
}

/**
 * The code inside the fence an assistant wraps its answer in, or the reply itself when it
 * used none. Of several blocks, the largest: the drawing, not the install command above it.
 */
export function unfence(reply: string): string {
  let best: string | null = null;
  for (const body of fenced(reply)) {
    if (best === null || body.length > best.length) best = body;
  }
  return (best ?? reply).trim();
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function sketchOf(shapes: unknown): AiReply {
  if (!Array.isArray(shapes)) {
    return { kind: "unknown", why: 'A sketch needs "elements": a list of shapes.' };
  }
  if (shapes.length > MAX_SKETCH_ELEMENTS) {
    return {
      kind: "unknown",
      why: `That is ${shapes.length.toLocaleString("en-US")} shapes. A sketch holds 5,000 at most.`,
    };
  }
  const bad = shapes.findIndex((shape) => !isObject(shape) || typeof shape["type"] !== "string");
  if (bad >= 0) {
    return {
      kind: "unknown",
      why: `Shape ${bad + 1} of the list is not a shape: each needs a "type", like "rectangle".`,
    };
  }
  return { kind: "sketch", sketch: { elements: shapes as Skeleton[] } };
}

export function readAiReply(reply: string): AiReply {
  const text = unfence(reply);
  if (!text) return { kind: "empty" };
  if (looksLikeMermaid(text)) return { kind: "mermaid", definition: text };

  if (!/^[[{]/.test(text)) {
    return {
      kind: "unknown",
      why: "This is neither a Mermaid diagram nor a sketch. Ask the AI to answer with only the diagram, as the guide describes.",
    };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return {
      kind: "unknown",
      why: "This is not valid JSON, most often because the answer was cut off before it was complete. Ask the AI to send it again, shorter.",
    };
  }
  if (Array.isArray(data)) return sketchOf(data);
  if (isObject(data)) {
    if (data["type"] === "osidraw") return { kind: "scene", json: text };
    if (data["type"] === SKETCH_TYPE) return sketchOf(data["elements"]);
  }
  return {
    kind: "unknown",
    why: `The JSON has no "type": "${SKETCH_TYPE}". Ask the AI to follow the guide's format.`,
  };
}
