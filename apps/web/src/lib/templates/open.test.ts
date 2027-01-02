import { describe, expect, it, vi } from "vitest";
import type { BoardSummary, OsidrawFile } from "@drawnosaurus/contract";
import { ApiClientError } from "../api/client.ts";
import { FACES_WAIT_MS, addTo, openAsNew } from "./open.ts";

const file: OsidrawFile = {
  type: "osidraw",
  version: 1,
  elements: [{ id: "one", type: "rectangle" } as never],
};

/** A store that writes down what it is asked, and can refuse a new drawing. */
function desk(refusal?: Error) {
  const asked: unknown[][] = [];
  const summary = { slug: "new", title: "", rev: 3 } as BoardSummary;
  return {
    asked,
    store: {
      async create(title: string) {
        asked.push(["create", title]);
        if (refusal) throw refusal;
        return summary;
      },
      async replace(...of: unknown[]) {
        asked.push(["replace", ...of]);
        return summary as never;
      },
    },
  };
}

const chart = { name: "Gantt chart", load: async () => file };

describe("a template as a new drawing", () => {
  it("is named after it and filled with its file as it is", async () => {
    const { store, asked } = desk();
    expect((await openAsNew(store, chart))?.slug).toBe("new");
    expect(asked).toEqual([
      ["create", "Gantt chart"],
      ["replace", "new", file, 3],
    ]);
  });

  it("asks for no drawing when its file does not come", async () => {
    const { store, asked } = desk();
    const gone = { name: "Gone", load: () => Promise.reject(new Error("offline")) };
    await expect(openAsNew(store, gone)).rejects.toThrow("offline");
    expect(asked, "no empty drawing left behind").toEqual([]);
  });

  it("says null to who may not make one, and throws whatever else goes wrong", async () => {
    const refused = new ApiClientError(403, "host_only", "guests cannot create boards");
    expect(await openAsNew(desk(refused).store, chart)).toBeNull();
    const broken = new ApiClientError(500, "internal", "it broke");
    await expect(openAsNew(desk(broken).store, chart)).rejects.toBe(broken);
  });
});

describe("a template into this drawing", () => {
  const engine = (takes: boolean) => {
    const calls: unknown[][] = [];
    return {
      calls,
      screenToWorld: (x: number, y: number) => ({ x: x * 2, y: y * 2 }),
      insertJson: (json: string, at?: { x: number; y: number }) => {
        calls.push(["insert", JSON.parse(json), at]);
        return takes;
      },
      zoomToFitSelectionInViewport: () => void calls.push(["fit"]),
    };
  };
  const how = {
    faces: async () => {},
    middle: () => ({ x: 400, y: 300 }),
    measureRoom: async () => {},
    stands: () => true,
  };
  /** Something to wait for, and what lets it come. */
  const held = () => {
    let come = (): void => {};
    const it = new Promise<void>((resolve) => (come = resolve));
    return { it, come: () => come() };
  };

  it("names the template frames in the insert", async () => {
    const board = engine(true);
    await addTo(
      board,
      { ...file, elements: [{ ...file.elements[0]!, type: "frame" }, ...file.elements] },
      { ...how, film: "Launch" },
    );
    expect(board.calls[0]?.[1]).toEqual({
      ...file,
      elements: [{ ...file.elements[0], type: "frame", film: "Launch" }, ...file.elements],
    });
  });
  it("goes about the middle of the view, fitted once the panel it opens is measured", async () => {
    const board = engine(true);
    const panel = held();
    const measureRoom = () => panel.it.then(() => void board.calls.push(["measure"]));
    expect(await addTo(board, file, { ...how, measureRoom })).toBe(true);
    expect(board.calls, "not before").toEqual([["insert", file, { x: 800, y: 600 }]]);
    panel.come();
    await expect.poll(() => board.calls.slice(1)).toEqual([["measure"], ["fit"]]);
  });

  it("waits for the typefaces its words are in, and then asks where the middle is", async () => {
    const board = engine(true);
    const faces = held();
    let middle = { x: 0, y: 0 };
    const added = addTo(board, file, { ...how, faces: () => faces.it, middle: () => middle });
    await new Promise((done) => setTimeout(done, 20));
    expect(board.calls, "its words would be laid out in a stand-in").toEqual([]);
    middle = { x: 50, y: 60 };
    faces.come();
    expect(await added).toBe(true);
    expect(board.calls[0]).toEqual(["insert", file, { x: 100, y: 120 }]);
  });

  it("is not kept away by a typeface that never answers", async () => {
    vi.useFakeTimers();
    try {
      const board = engine(true);
      const added = addTo(board, file, { ...how, faces: () => new Promise(() => {}) });
      await vi.advanceTimersByTimeAsync(FACES_WAIT_MS - 1);
      expect(board.calls).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(await added).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not go in once she has gone elsewhere", async () => {
    const board = engine(true);
    const faces = held();
    let stands = true;
    const added = addTo(board, file, { ...how, faces: () => faces.it, stands: () => stands });
    stands = false;
    faces.come();
    expect(await added).toBe(false);
    expect(board.calls).toEqual([]);
  });

  it("moves nothing when the engine does not take it", async () => {
    const board = engine(false);
    const measureRoom = () => expect.fail("measured");
    expect(await addTo(board, file, { ...how, measureRoom })).toBe(false);
    expect(board.calls).toHaveLength(1);
  });
});
