import { describe, expect, it } from "vitest";
import type { BoardSummary, OsidrawFile } from "@drawnosaurus/contract";
import { ApiClientError } from "../api/client.ts";
import { addTo, openAsNew } from "./open.ts";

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

  it("goes about the middle of the view, fitted once the panel it opens is measured", async () => {
    const board = engine(true);
    let opened = (): void => {};
    const panel = new Promise<void>((resolve) => (opened = resolve));
    const room = () => panel.then(() => void board.calls.push(["measure"]));
    expect(addTo(board, file, { x: 400, y: 300 }, room)).toBe(true);
    await Promise.resolve();
    expect(board.calls, "not before").toEqual([["insert", file, { x: 800, y: 600 }]]);
    opened();
    await expect.poll(() => board.calls.slice(1)).toEqual([["measure"], ["fit"]]);
  });

  it("moves nothing when the engine does not take it", () => {
    const board = engine(false);
    expect(addTo(board, file, { x: 0, y: 0 }, () => expect.fail("measured"))).toBe(false);
    expect(board.calls).toHaveLength(1);
  });
});
