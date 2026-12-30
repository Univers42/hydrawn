import { describe, expect, it, vi } from "vitest";
import type { EraserMode } from "@osionos/draw-engine/types";
import {
  bootEraser,
  nextKind,
  nextSize,
  persistEraserPrefs,
  pickEraserMode,
  pickEraserSize,
  readEraserPrefs,
  sizeName,
  type EraserEngine,
} from "./eraserOptions.ts";

/** An engine that clamps as the real one does, and remembers what it was asked. */
function fakeEngine(initial = 20): EraserEngine & { asked: number[]; askedModes: string[] } {
  let size = initial;
  let mode: EraserMode = "object";
  const asked: number[] = [];
  const askedModes: string[] = [];
  return {
    asked,
    askedModes,
    setEraserSize(next: number): number {
      asked.push(next);
      if (Number.isFinite(next)) size = Math.min(Math.max(next, 8), 192);
      return size;
    },
    eraserSize: () => size,
    setEraserMode(next: EraserMode): EraserMode {
      askedModes.push(next);
      // A name the engine does not know changes nothing, as the real one's does.
      if (next === "object" || next === "cut" || next === "trim") mode = next;
      return mode;
    },
    eraserMode: () => mode,
  };
}

const NOTHING = { size: null, mode: null };

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    get length() {
      return items.size;
    },
  };
}

const KEY = "drawnosaurus:eraser";

describe("readEraserPrefs", () => {
  it("has nothing to say when nothing was stored", () => {
    expect(readEraserPrefs(fakeStorage())).toEqual(NOTHING);
    expect(readEraserPrefs(undefined)).toEqual(NOTHING);
  });

  it("reads back the size that was stored", () => {
    expect(readEraserPrefs(fakeStorage({ [KEY]: '{"size":40}' }))).toEqual({
      size: 40,
      mode: null,
    });
  });

  it("reads back the mode that was stored, and each without the other", () => {
    expect(readEraserPrefs(fakeStorage({ [KEY]: '{"size":40,"mode":"cut"}' }))).toEqual({
      size: 40,
      mode: "cut",
    });
    expect(readEraserPrefs(fakeStorage({ [KEY]: '{"mode":"cut"}' }))).toEqual({
      size: null,
      mode: "cut",
    });
    expect(readEraserPrefs(fakeStorage({ [KEY]: '{"mode":"trim"}' })).mode).toBe("trim");
  });

  it("ignores a mode that is not one the engine has", () => {
    for (const stored of ['{"mode":"slice"}', '{"mode":3}', '{"mode":null}', '{"mode":""}']) {
      expect(readEraserPrefs(fakeStorage({ [KEY]: stored })), stored).toEqual(NOTHING);
    }
  });

  it("ignores what is not a usable size rather than handing it to the engine", () => {
    for (const stored of [
      "",
      "nonsense",
      "null",
      "[]",
      '{"size":"big"}',
      '{"size":-4}',
      '{"size":0}',
      '{"size":null}',
    ]) {
      expect(readEraserPrefs(fakeStorage({ [KEY]: stored })), stored).toEqual(NOTHING);
    }
  });

  it("survives a storage that throws", () => {
    const storage = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readEraserPrefs(storage)).toEqual(NOTHING);
  });
});

describe("persistEraserPrefs", () => {
  it("writes what readEraserPrefs reads", () => {
    const storage = fakeStorage();
    persistEraserPrefs(storage, { size: 80, mode: "cut" });
    expect(readEraserPrefs(storage)).toEqual({ size: 80, mode: "cut" });
  });

  it("writes the half it is given and leaves the other as stored", () => {
    const storage = fakeStorage({ [KEY]: JSON.stringify({ size: 80, mode: "cut" }) });
    persistEraserPrefs(storage, { size: 10 });
    expect(readEraserPrefs(storage)).toEqual({ size: 10, mode: "cut" });
    persistEraserPrefs(storage, { mode: "trim" });
    expect(readEraserPrefs(storage)).toEqual({ size: 10, mode: "trim" });
  });

  it("does not throw when the storage does, or is not there", () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(() => persistEraserPrefs(storage, { size: 80, mode: "object" })).not.toThrow();
    expect(() => persistEraserPrefs(undefined, { size: 80, mode: "object" })).not.toThrow();
  });
});

describe("bootEraser", () => {
  it("leaves the engine's default alone when nothing was stored", () => {
    const engine = fakeEngine(20);
    const trail = { setSize: vi.fn() };
    expect(bootEraser(engine, NOTHING, trail)).toEqual({ size: 20, mode: "object" });
    expect(engine.asked, "the web held a default size of its own").toEqual([]);
    expect(engine.askedModes, "the web held a default mode of its own").toEqual([]);
    expect(trail.setSize).toHaveBeenCalledWith(20);
  });

  it("hands the stored mode to the engine", () => {
    const engine = fakeEngine(20);
    expect(bootEraser(engine, { size: null, mode: "cut" }, { setSize: vi.fn() })).toEqual({
      size: 20,
      mode: "cut",
    });
    expect(engine.askedModes).toEqual(["cut"]);
    expect(engine.asked).toEqual([]);
  });

  it("hands the stored size to the engine and shows what the engine kept", () => {
    const engine = fakeEngine(20);
    const trail = { setSize: vi.fn() };
    // Stored by a build with a wider range: the engine's clamp decides, not the web.
    expect(bootEraser(engine, { size: 500, mode: null }, trail)).toEqual({
      size: 192,
      mode: "object",
    });
    expect(engine.asked).toEqual([500]);
    expect(trail.setSize).toHaveBeenCalledWith(192);
  });
});

describe("pickEraserSize", () => {
  it("sets the engine, makes the trail as wide, and stores the engine's answer", () => {
    const engine = fakeEngine(20);
    const trail = { setSize: vi.fn() };
    const storage = fakeStorage();
    expect(pickEraserSize(engine, 40, trail, storage)).toEqual({ size: 40, mode: "object" });
    expect(engine.eraserSize()).toBe(40);
    expect(trail.setSize).toHaveBeenCalledWith(40);
    // The size and nothing else: a mode nobody picked is the engine's default, not ours.
    expect(readEraserPrefs(storage)).toEqual({ size: 40, mode: null });
  });

  it("stores the size the engine kept, not the one asked for", () => {
    const engine = fakeEngine(20);
    const storage = fakeStorage();
    expect(pickEraserSize(engine, 4, { setSize: vi.fn() }, storage)).toEqual({
      size: 8,
      mode: "object",
    });
    expect(readEraserPrefs(storage)).toEqual({ size: 8, mode: null });
  });
});

describe("pickEraserMode", () => {
  it("sets the engine and stores the engine's answer, beside the size that is stored", () => {
    const engine = fakeEngine(40);
    const storage = fakeStorage({ [KEY]: JSON.stringify({ size: 40 }) });
    expect(pickEraserMode(engine, "cut", { setSize: vi.fn() }, storage)).toEqual({
      size: 40,
      mode: "cut",
    });
    expect(engine.eraserMode()).toBe("cut");
    expect(readEraserPrefs(storage)).toEqual({ size: 40, mode: "cut" });

    expect(pickEraserMode(engine, "object", { setSize: vi.fn() }, storage).mode).toBe("object");
    expect(readEraserPrefs(storage).mode).toBe("object");
  });
});

describe("two boards open on one origin", () => {
  it("a mode picked on one does not put back the size the other has since changed", () => {
    const storage = fakeStorage();
    const [here, there] = [fakeEngine(20), fakeEngine(20)];
    const trail = { setSize: vi.fn() };
    pickEraserSize(here, 40, trail, storage);
    // The other board's engine still has 20: it was mounted before the pick.
    pickEraserMode(there, "cut", trail, storage);
    expect(readEraserPrefs(storage)).toEqual({ size: 40, mode: "cut" });
  });

  it("a size picked on one does not put back the mode the other has since changed", () => {
    const storage = fakeStorage();
    const [here, there] = [fakeEngine(20), fakeEngine(20)];
    const trail = { setSize: vi.fn() };
    pickEraserMode(here, "trim", trail, storage);
    pickEraserSize(there, 80, trail, storage);
    expect(readEraserPrefs(storage)).toEqual({ size: 80, mode: "trim" });
  });
});

describe("a kind and a size by key", () => {
  const SIZES = [10, 20, 40, 80];

  it("goes round the kinds", () => {
    expect(nextKind("object")).toBe("cut");
    expect(nextKind("cut")).toBe("trim");
    expect(nextKind("trim")).toBe("object");
  });

  it("steps along the sizes and stops at the ends", () => {
    expect(nextSize(20, true, SIZES)).toBe(40);
    expect(nextSize(20, false, SIZES)).toBe(10);
    expect(nextSize(80, true, SIZES)).toBe(80);
    expect(nextSize(10, false, SIZES)).toBe(10);
  });

  it("goes to the neighbour from a size that is none of them", () => {
    expect(nextSize(192, false, SIZES)).toBe(80);
    expect(nextSize(192, true, SIZES)).toBe(192);
    expect(nextSize(8, true, SIZES)).toBe(10);
    expect(nextSize(33, true, SIZES)).toBe(40);
    expect(nextSize(33, false, SIZES)).toBe(20);
  });

  it("calls a size by its letter, and by its number when it has none", () => {
    const named = [
      { label: "M", value: 20 },
      { label: "XL", value: 80 },
    ];
    expect(sizeName(80, named)).toBe("XL");
    expect(sizeName(192, named)).toBe("192");
  });
});
