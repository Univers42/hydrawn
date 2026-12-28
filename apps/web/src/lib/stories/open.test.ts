import { describe, expect, it } from "vitest";
import type { BoardSummary, OsidrawFile } from "@drawnosaurus/contract";
import { openStory } from "./open.ts";
import type { Story } from "./index.ts";

/** A gallery with one drawing in it already, and a record of what was asked of it. */
function gallery() {
  const scenes = new Map<string, OsidrawFile>([
    ["hello", { type: "osidraw", version: 1, elements: [] }],
  ]);
  const titles = new Map<string, string>([["hello", "hello"]]);
  let made = 0;
  return {
    scenes,
    titles,
    store: {
      async create(title: string): Promise<BoardSummary> {
        made += 1;
        const slug = `new${made}`;
        titles.set(slug, title);
        scenes.set(slug, { type: "osidraw", version: 1, elements: [] });
        return { slug, title, rev: 7 } as BoardSummary;
      },
      async replace(slug: string, scene: OsidrawFile, rev: number) {
        if (!scenes.has(slug)) throw new Error(`no board ${slug}`);
        if (rev !== 7) throw new Error(`replaced at rev ${rev}, not the one it was made at`);
        scenes.set(slug, scene);
        return { slug } as never;
      },
    },
  };
}

const file: OsidrawFile = {
  type: "osidraw",
  version: 1,
  elements: [{ id: "scene", type: "frame" } as never],
};

const story = (load: Story["load"] = async () => file): Story => ({
  id: "tale",
  name: "A tale",
  description: "Told in scenes.",
  length: "a minute",
  load,
});

describe("opening a story", () => {
  it("makes a new board of its own, named after it, and touches no other", async () => {
    const { store, scenes, titles } = gallery();
    const opened = await openStory(store, story());

    expect(opened.slug).toBe("new1");
    expect(titles.get("new1")).toBe("A tale");
    expect(scenes.get("new1")).toBe(file);
    // The drawing that was there is exactly as it was: nothing was put in it.
    expect(scenes.get("hello")?.elements).toEqual([]);
    expect([...scenes.keys()]).toEqual(["hello", "new1"]);
  });

  it("is a fresh copy every time", async () => {
    const { store, scenes } = gallery();
    const first = await openStory(store, story());
    const second = await openStory(store, story());
    expect(first.slug).not.toBe(second.slug);
    expect(scenes.size).toBe(3);
  });

  it("makes nothing when the story cannot be loaded", async () => {
    const { store, scenes } = gallery();
    const broken = story(async () => {
      throw new Error("offline");
    });
    await expect(openStory(store, broken)).rejects.toThrow("offline");
    expect([...scenes.keys()], "no empty board left behind").toEqual(["hello"]);
  });
});
