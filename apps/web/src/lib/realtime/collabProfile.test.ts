import { describe, expect, it } from "vitest";
import {
  CURSOR_SHAPES,
  NAME_MAX_LENGTH,
  PROFILE_COLORS,
  SHAPE_ORDER,
  cleanColor,
  cleanName,
  cleanShape,
  keepChosenProfile,
  readChosenProfile,
} from "./collabProfile.ts";

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("collabProfile", () => {
  it("offers every shape it can draw, and colours that are all #rrggbb", () => {
    expect([...SHAPE_ORDER].sort()).toEqual(Object.keys(CURSOR_SHAPES).sort());
    for (const color of PROFILE_COLORS) expect(color).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("makes a name one trimmed line of bounded length", () => {
    expect(cleanName("  Ada \n Lovelace  ")).toBe("Ada Lovelace");
    expect(Array.from(cleanName("x".repeat(200)))).toHaveLength(NAME_MAX_LENGTH);
    expect(cleanName("   ")).toBe("");
    expect(cleanName(42)).toBe("");
  });

  it("takes only a #rrggbb colour, since it ends up in a style", () => {
    expect(cleanColor("#E03131", "#000000")).toBe("#e03131");
    expect(cleanColor("red; background: url(x)", "#1971c2")).toBe("#1971c2");
    expect(cleanColor(undefined, "#1971c2")).toBe("#1971c2");
  });

  it("reads an unknown shape, or a hostile key, as the arrow", () => {
    expect(cleanShape("heart")).toBe("heart");
    expect(cleanShape("hexagon")).toBe("arrow");
    expect(cleanShape("__proto__")).toBe("arrow");
    expect(cleanShape(undefined)).toBe("arrow");
  });

  it("keeps a choice and reads it back", () => {
    const store = memoryStore();
    expect(readChosenProfile(store)).toBeNull();
    keepChosenProfile(store, { name: "Ada", color: "#e03131", shape: "star" });
    expect(readChosenProfile(store)).toEqual({ name: "Ada", color: "#e03131", shape: "star" });
  });

  it("treats a damaged or incomplete stored choice as none", () => {
    const key = "drawnosaurus:collabProfile";
    expect(readChosenProfile(memoryStore({ [key]: "{not json" }))).toBeNull();
    expect(readChosenProfile(memoryStore({ [key]: '{"name":"","color":"#e03131"}' }))).toBeNull();
    expect(readChosenProfile(memoryStore({ [key]: '{"name":"Ada","color":"red"}' }))).toBeNull();
    expect(readChosenProfile(null)).toBeNull();
  });
});
