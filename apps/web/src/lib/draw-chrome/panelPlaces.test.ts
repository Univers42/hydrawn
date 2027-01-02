import { describe, expect, it } from "vitest";
import { ofTheBoard, panelPlaces, type PlaceFacts } from "./panelPlaces.ts";
import { everyRow } from "./paletteGhost.ts";

const facts = (patch: Partial<PlaceFacts> = {}): PlaceFacts => ({
  can: everyRow(),
  animate: true,
  scene: true,
  turned: true,
  count: 2,
  group: false,
  board: ["script", "scenes", "voice", "video", "library", "chat"],
  ...patch,
});
const ids = (patch: Partial<PlaceFacts> = {}): string[] =>
  panelPlaces(facts(patch)).map((place) => place.id);

describe("panelPlaces", () => {
  it("names a row only where the panel draws it", () => {
    expect(ids()).toEqual(expect.arrayContaining(["width", "appears", "sceneHold", "align"]));
    expect(ids({ can: everyRow(["strokeWidth", "align"]) })).not.toEqual(
      expect.arrayContaining(["width"]),
    );
    expect(ids({ animate: false })).not.toContain("appears");
    expect(ids({ scene: false })).not.toContain("sceneHold");
    expect(ids({ count: 1 })).not.toContain("group");
    expect(ids()).toEqual(
      expect.arrayContaining(["pressure", "letterSpacing", "angle", "tracing"]),
    );
    expect(ids({ can: everyRow(["tracing", "pressure"]), turned: false })).not.toEqual(
      expect.arrayContaining(["angle"]),
    );
    expect(ids({ count: 1, group: true })).toContain("group");
  });

  it("on a phone and a tablet, which draw no style rows, has the ways to animate and the board's", () => {
    const small = ids({ can: null });
    expect(small).toEqual(
      expect.arrayContaining(["appears", "moves", "joint", "sceneHold", "script", "chat"]),
    );
    expect(small).not.toEqual(expect.arrayContaining(["width"]));
    expect(small).not.toEqual(expect.arrayContaining(["align"]));
    expect(ids({ can: null, animate: false, scene: false, board: ["script"] })).toEqual(["script"]);
  });

  it("goes to the piece of a scene by the one row that is drawn", () => {
    const piece = (off: Parameters<typeof everyRow>[0]) =>
      panelPlaces(facts({ can: everyRow(off) })).find((place) => place.id === "piece")?.section;
    expect(piece([])).toBe("style");
    expect(piece(["nextPiece"])).toBe("animate");
    expect(piece(["nextPiece", "pieceOf"])).toBeUndefined();
  });

  it("goes to the library where the host keeps one", () => {
    expect(panelPlaces(facts()).find((place) => place.id === "library")).toEqual({
      id: "library",
      name: "Library",
      section: "library",
    });
    expect(ofTheBoard({ section: "library" })).toBe(true);
    expect(ids({ board: ["video", "chat"] })).not.toContain("library");
  });

  it("knows which tab each is on, and names each once", () => {
    for (const place of panelPlaces(facts())) {
      expect(ofTheBoard(place), place.id).toBe(place.row === undefined);
    }
    expect(new Set(ids()).size).toBe(ids().length);
    const names = panelPlaces(facts()).map((place) => place.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

it("offers the presentation place once with its row", () => {
  expect(ids({ filmRow: true }).filter((id) => id === "sceneFilm")).toHaveLength(1);
  expect(ids()).not.toContain("sceneFilm");
  expect(ids({ filmRow: true, scene: false })).not.toContain("sceneFilm");
});
