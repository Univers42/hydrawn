import type { DrawElementDto } from "@drawnosaurus/contract";
import { skeletonToElements, type SkeletonResult } from "../mermaid/skeleton.ts";
import type { AiReply } from "./reply.ts";

/**
 * An AI's reply as elements for `engine.insertJson`, which lays every text out in the
 * board's fonts and grows a shape that no longer holds its label. Nothing here measures or
 * positions: a sketch's numbers are the AI's, and the layout that follows is the engine's.
 */

/**
 * A sketch's elements. The conversion is the Mermaid import's own
 * (`skeletonToElements`), with one thing put right for a drawing a person will present:
 * that function puts each frame under everything before it, so three frames come out
 * third, second, first — and a frame nobody placed on the path is presented in array
 * order (`docs/reference/presentation.md`). Scenes are listed in the order they are told.
 */
export function sketchElements(sketch: SkeletonResult): DrawElementDto[] {
  const elements = skeletonToElements(sketch);
  const frames = elements.filter((element) => element.type === "frame").reverse();
  return [...frames, ...elements.filter((element) => element.type !== "frame")];
}

export interface PlaceDeps {
  /** The Mermaid import (`mermaid/importMermaid.ts`), loaded when a reply needs it. */
  mermaid: (definition: string) => Promise<DrawElementDto[]>;
}

/** Throws, in words for the dialog, when the reply holds nothing that can be placed. */
export async function replyElements(reply: AiReply, deps: PlaceDeps): Promise<DrawElementDto[]> {
  switch (reply.kind) {
    case "mermaid":
      return deps.mermaid(reply.definition);
    case "sketch":
      if (reply.sketch.elements.length === 0) throw new Error("The sketch is empty.");
      return sketchElements(reply.sketch);
    case "scene": {
      const elements = (JSON.parse(reply.json) as { elements?: unknown }).elements;
      if (!Array.isArray(elements) || elements.length === 0) {
        throw new Error("The scene has no elements.");
      }
      return elements as DrawElementDto[];
    }
    case "empty":
      return [];
    case "unknown":
      throw new Error(reply.why);
  }
}
