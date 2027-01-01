import { describe, expect, it } from "vitest";
import type { BoardSummary, OsidrawFile } from "@drawnosaurus/contract";
import { ApiClientError } from "../api/client.ts";
import { openAsNew } from "./open.ts";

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
