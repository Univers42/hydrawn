import { describe, expect, it, vi } from "vitest";
import {
  bootEraser,
  eraserPanelVisible,
  persistEraserPrefs,
  pickEraserSize,
  readEraserPrefs,
  type EraserEngine,
} from "./eraserOptions.ts";

/** An engine that clamps as the real one does, and remembers what it was asked. */
function fakeEngine(initial = 20): EraserEngine & { asked: number[] } {
  let size = initial;
  const asked: number[] = [];
  return {
    asked,
    setEraserSize(next: number): number {
      asked.push(next);
      if (Number.isFinite(next)) size = Math.min(Math.max(next, 8), 192);
      return size;
    },
    eraserSize: () => size,
  };
}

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
    expect(readEraserPrefs(fakeStorage())).toEqual({ size: null });
    expect(readEraserPrefs(undefined)).toEqual({ size: null });
  });

  it("reads back the size that was stored", () => {
    expect(readEraserPrefs(fakeStorage({ [KEY]: '{"size":40}' }))).toEqual({ size: 40 });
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
      expect(readEraserPrefs(fakeStorage({ [KEY]: stored })), stored).toEqual({ size: null });
    }
  });

  it("survives a storage that throws", () => {
    const storage = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readEraserPrefs(storage)).toEqual({ size: null });
  });
});

describe("persistEraserPrefs", () => {
  it("writes what readEraserPrefs reads", () => {
    const storage = fakeStorage();
    persistEraserPrefs(storage, { size: 80 });
    expect(readEraserPrefs(storage)).toEqual({ size: 80 });
  });

  it("does not throw when the storage does, or is not there", () => {
    const storage = {
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(() => persistEraserPrefs(storage, { size: 80 })).not.toThrow();
    expect(() => persistEraserPrefs(undefined, { size: 80 })).not.toThrow();
  });
});

describe("bootEraser", () => {
  it("leaves the engine's default alone when nothing was stored", () => {
    const engine = fakeEngine(20);
    const trail = { setSize: vi.fn() };
    expect(bootEraser(engine, { size: null }, trail)).toEqual({ size: 20 });
    expect(engine.asked, "the web held a default of its own").toEqual([]);
    expect(trail.setSize).toHaveBeenCalledWith(20);
  });

  it("hands the stored size to the engine and shows what the engine kept", () => {
    const engine = fakeEngine(20);
    const trail = { setSize: vi.fn() };
    // Stored by a build with a wider range: the engine's clamp decides, not the web.
    expect(bootEraser(engine, { size: 500 }, trail)).toEqual({ size: 192 });
    expect(engine.asked).toEqual([500]);
    expect(trail.setSize).toHaveBeenCalledWith(192);
  });
});

describe("pickEraserSize", () => {
  it("sets the engine, makes the trail as wide, and stores the engine's answer", () => {
    const engine = fakeEngine(20);
    const trail = { setSize: vi.fn() };
    const storage = fakeStorage();
    expect(pickEraserSize(engine, 40, trail, storage)).toEqual({ size: 40 });
    expect(engine.eraserSize()).toBe(40);
    expect(trail.setSize).toHaveBeenCalledWith(40);
    expect(readEraserPrefs(storage)).toEqual({ size: 40 });
  });

  it("stores the size the engine kept, not the one asked for", () => {
    const engine = fakeEngine(20);
    const storage = fakeStorage();
    expect(pickEraserSize(engine, 4, { setSize: vi.fn() }, storage)).toEqual({ size: 8 });
    expect(readEraserPrefs(storage)).toEqual({ size: 8 });
  });
});

describe("eraserPanelVisible", () => {
  const resting = { tool: "eraser", dragging: false, previous: false, presenting: false } as const;

  it("is there for the eraser and for nothing else", () => {
    expect(eraserPanelVisible(resting)).toBe(true);
    expect(eraserPanelVisible({ ...resting, tool: "select" })).toBe(false);
    expect(eraserPanelVisible({ ...resting, tool: "freedraw" })).toBe(false);
  });

  it("is not there while presenting", () => {
    expect(eraserPanelVisible({ ...resting, presenting: true })).toBe(false);
  });

  it("holds still during a gesture", () => {
    // The pen's eraser end makes the eraser the tool for one stroke and gives the tool
    // back at the release; a panel flashing in under the pen for that stroke is noise.
    expect(eraserPanelVisible({ ...resting, dragging: true, previous: false })).toBe(false);
    // And a sweep with the eraser itself keeps the panel it started with.
    expect(eraserPanelVisible({ ...resting, tool: "select", dragging: true, previous: true })).toBe(
      true,
    );
  });
});
