import { describe, it, expect } from "vitest";
import {
  cleanName,
  clipName,
  foldName,
  sameName,
  filmsOf,
  isNamed,
  filmOfScene,
  resolveCurrent,
  followSelection,
  scenesMeant,
  filmsMeant,
  rowValue,
  matches,
  freeName,
  splitParts,
  withFilm,
  readKeptFilm,
  keepFilm,
  sceneAt,
} from "./films.ts";

const boxes = [
  { id: "b", step: 2, film: "Deck 10" },
  { id: "z", step: 1 },
  { id: "a", step: 1, film: "Deck 2" },
  { id: "c", step: 1, film: "Deck 10" },
];
describe("presentation names", () => {
  it("fits one line in 64 UTF-16 units on a character boundary", () => {
    expect(cleanName("  De\u0301mo\n  \u0000 day ")).toBe("Démo day");
    expect(cleanName("a" + "😀".repeat(32))).toBe("a" + "😀".repeat(31));
    expect(cleanName(" \n")).toBeNull();
    expect(clipName("Short")).toBe("Short");
    expect(clipName("a".repeat(24))).toBe("a".repeat(24));
    expect(clipName("a".repeat(30))).toBe("a".repeat(23) + "…");
    expect(clipName("😀".repeat(15), 10)).toBe("😀".repeat(4) + "…");
  });
  it("folds a search while keeping distinct names in the list", () => {
    expect(foldName("  Été\n 2027 ")).toBe("ete 2027");
    expect(sameName("LaUnch", "launch")).toBe(true);
    expect(sameName("Intro", "Intro 2")).toBe(false);
    const films = filmsOf(boxes);
    expect(films).toEqual([
      { name: "Deck 2", scenes: ["a"] },
      { name: "Deck 10", scenes: ["c", "b"] },
      { name: null, scenes: ["z"] },
    ]);
    expect(isNamed(films)).toBe(true);
    expect(isNamed(filmsOf([{ id: "z", step: 1 }]))).toBe(false);
    expect(filmOfScene(boxes, "a")).toBe("Deck 2");
    expect(filmOfScene(boxes, "z")).toBeNull();
    expect(filmOfScene(boxes, "missing")).toBeUndefined();
    expect(filmsOf([...boxes].reverse())).toEqual(films);
    expect(filmsOf(boxes.filter((b) => b.film))).toHaveLength(2);
    expect(matches(films, "déck 2")).toEqual({ rows: [films[0]], create: null });
    expect(matches(films, "  Intro ")).toEqual({ rows: [], create: "Intro" });
    expect(matches(films, "")).toEqual({ rows: [films[0], films[1]], create: null });
    expect(freeName("deck 2", ["Deck 2"])).toBe("deck 2 2");
    expect(freeName("a".repeat(64), ["a".repeat(64)]).length).toBeLessThanOrEqual(64);
    expect(freeName("   ", [])).toBe("Presentation");
  });
  it("resolves the kept name, its anchor, the scene in view and finally the list", () => {
    const resolve = (name: string | null, frameId: string, view: string | null) =>
      resolveCurrent({ name, frameId }, boxes, () => view);
    expect(resolve("Deck 2", "b", "z").frameId).toBe("a");
    expect(resolve("Old", "b", "a").name).toBe("Deck 10");
    expect(resolve("Old", "z", "a").name).toBeNull();
    expect(resolve("Old", "gone", "b").frameId).toBe("b");
    expect(resolve("Old", "gone", null).name).toBe("Deck 2");
    expect(resolveCurrent(null, boxes, () => null)).toEqual({ name: "Deck 2", frameId: "a" });
  });
  it("follows a named selection and holds on an unnamed or mixed selection", () => {
    const current = { name: null, frameId: "z" };
    expect(followSelection(current, ["b"], boxes).name).toBe("Deck 10");
    expect(followSelection(current, ["z"], boxes)).toBe(current);
    expect(followSelection(current, ["a", "b"], boxes)).toBe(current);
    const child = { type: "text", id: "x", frameId: "b" };
    expect(scenesMeant([child, { id: "a", type: "frame" }]).ids).toEqual(["a"]);
    expect(scenesMeant([child, child])).toEqual({ ids: ["b"], own: false });
    expect(scenesMeant([]).ids).toEqual([]);
    expect(rowValue(filmsMeant(["a", "b"], boxes)).kind).toBe("several");
    expect(rowValue([null]).kind).toBe("none");
    expect(rowValue(["Deck"])).toEqual({ kind: "one", name: "Deck" });
  });
  it("leaves an empty run unnamed and writes membership only on frames", () => {
    const order = ["a", "b", "c", "d"].map((id) => ({ id, name: id }));
    const names = new Map([
      [0, "First"],
      [1, ""],
      [2, "Last"],
    ]);
    expect(splitParts(order, new Set(names.keys()), names)).toEqual([
      { film: "First", ids: ["a"] },
      { film: "Last", ids: ["c", "d"] },
    ]);
    expect(splitParts(order, new Set(), names)[0]?.ids).toHaveLength(4);
    expect(withFilm([{ type: "frame" }, { type: "text" }], "Intro")).toEqual([
      { type: "frame", film: "Intro" },
      { type: "text" },
    ]);
  });
  it("can keep a choice with or without browser storage", () => {
    const map = new Map<string, string>();
    const kept = { name: "Launch", frameId: "a" };
    keepFilm({ setItem: (k, v) => map.set(k, v) }, "one", kept);
    expect(readKeptFilm({ getItem: (k) => map.get(k) ?? null }, "one")).toEqual(kept);
    expect(readKeptFilm(null, "one")).toBeNull();
    expect(readKeptFilm({ getItem: () => "{bad" }, "one")).toBeNull();
    expect(readKeptFilm({ getItem: () => JSON.stringify({ name: 5 }) }, "one")).toBeNull();
  });
  it("finds the topmost visible scene under a point", () => {
    const list = [
      { id: "back", x: 0, y: 0, width: 200, height: 200, layer: 1, visible: true },
      { id: "front", x: 50, y: 50, width: 100, height: 100, layer: 3, visible: true },
      { id: "hidden", x: 60, y: 60, width: 80, height: 80, layer: 5, visible: false },
    ];
    expect(sceneAt(list, 10, 10)).toBe("back");
    expect(sceneAt(list, 80, 80)).toBe("front");
    expect(sceneAt(list, 250, 10)).toBeNull();
  });
});
