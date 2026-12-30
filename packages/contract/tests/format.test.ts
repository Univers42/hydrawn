import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { patchElementsSchema, replaceBoardSchema } from "../src/board.ts";
import { drawElementSchema } from "../src/element.ts";
import { FORMAT, MAX_FORMAT } from "../src/limits.ts";

/**
 * `FORMAT` counts the fields a build can keep, so it has to move when they do.
 *
 * Forgotten, nothing fails anywhere: an older tab goes on editing, and strips the new field
 * from everything it touches. So what an element may carry is written down beside the
 * number it came with, and adding to it turns this red until both have moved.
 */

interface JsonSchema {
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema | boolean;
  prefixItems?: JsonSchema[];
  anyOf?: JsonSchema[];
  enum?: unknown[];
  const?: unknown;
  additionalProperties?: JsonSchema | boolean;
}

/**
 * Every field an element may carry, nested ones by their path — `enter.kind` — and every
 * word a field may hold, `enter.kind=draw`: a word an older build does not know is dropped
 * by it as a field is. What a map holds under any key is `*`.
 *
 * ponytail: bounds are not in the list. A maximum raised, or a text allowed longer, is a
 * value an older build refuses as it refuses a new word, and this stays green: raise
 * `FORMAT` for it by hand.
 */
function fields(schema: JsonSchema, at = ""): string[] {
  const inside = [...(schema.anyOf ?? []), ...(schema.prefixItems ?? [])];
  if (typeof schema.items === "object") inside.push(schema.items);
  const words = [...(schema.enum ?? []), ...("const" in schema ? [schema.const] : [])];
  const under = schema.additionalProperties;
  return [
    ...words.map((word) => `${at}=${String(word)}`),
    ...(typeof under === "object" ? fields({ properties: { "*": under } }, at) : []),
    ...inside.flatMap((part) => fields(part, at)),
    ...Object.entries(schema.properties ?? {}).flatMap(([key, part]) => {
      const path = at ? `${at}.${key}` : key;
      return [path, ...fields(part, path)];
    }),
  ];
}

const KEPT = JSON.parse(
  readFileSync(new URL("./fixtures/format.json", import.meta.url), "utf8"),
) as { format: number; fields: string[] };

describe("the number of this build", () => {
  const now = [
    ...new Set(fields(z.toJSONSchema(drawElementSchema, { io: "input" }) as JsonSchema)),
  ].sort();

  it("finds the fields at all, nested ones too", () => {
    expect(now).toEqual(expect.arrayContaining(["id", "enter.kind", "acts.at", "type=arrow"]));
  });

  it("finds a word however the schema spells it, and what a map holds", () => {
    const list = (schema: z.ZodType) =>
      fields(z.toJSONSchema(schema, { io: "input" }) as JsonSchema);
    expect(list(z.object({ fill: z.enum(["solid", "wash"]) }))).toEqual([
      "fill",
      "fill=solid",
      "fill=wash",
    ]);
    expect(list(z.object({ fill: z.union([z.number(), z.literal("wash")]) }))).toEqual([
      "fill",
      "fill=wash",
    ]);
    expect(list(z.object({ by: z.record(z.string(), z.object({ kept: z.number() })) }))).toEqual([
      "by",
      "by.*",
      "by.*.kept",
    ]);
  });

  it("goes with the fields an element may carry", () => {
    expect(
      { format: FORMAT, fields: now },
      "a field, or a word one may hold, was added or removed: raise FORMAT by one (packages/contract/src/limits.ts), " +
        "unless that release has not shipped yet, and write both in tests/fixtures/format.json",
    ).toEqual(KEPT);
  });
});

describe("the number on a save", () => {
  it("is read on both, and is not asked for: absent is a build from before it", () => {
    const scene = { type: "osidraw", version: 1, elements: [] };
    expect(patchElementsSchema.parse({ elements: [], format: 3 }).format).toBe(3);
    expect(replaceBoardSchema.parse({ ...scene, format: 3 }).format).toBe(3);
    expect(patchElementsSchema.parse({ elements: [] })).toEqual({ elements: [] });
    expect(replaceBoardSchema.parse(scene)).toEqual(scene);
  });

  it("is a whole number, bounded like everything on the wire", () => {
    for (const format of ["3", 1.5, 0, -1, null, MAX_FORMAT + 1]) {
      expect(patchElementsSchema.safeParse({ elements: [], format }).success).toBe(false);
    }
  });
});
