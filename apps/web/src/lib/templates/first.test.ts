import { beforeEach, describe, expect, it } from "vitest";
import { firstLook, forgetFirst, lookFirstAt } from "./first.ts";

const TEMPLATES = [{ id: "flow-found" }, { id: "mindmap-trip" }];

describe("the template the window opens on", () => {
  beforeEach(() => forgetFirst());

  it("is none when nobody named one: the window opens on its cards", () => {
    expect(firstLook(TEMPLATES)).toBeNull();
  });

  it("is the one that was named, from its first frame", () => {
    lookFirstAt("mindmap-trip");
    expect(firstLook(TEMPLATES)).toEqual({ id: "mindmap-trip", step: 0 });
  });

  it("is heard once: the window opened next is on its cards again", () => {
    lookFirstAt("mindmap-trip");
    firstLook(TEMPLATES);
    expect(firstLook(TEMPLATES)).toBeNull();
  });

  it("is the last one named, when two were before a window opened", () => {
    lookFirstAt("flow-found");
    lookFirstAt("mindmap-trip");
    expect(firstLook(TEMPLATES)).toEqual({ id: "mindmap-trip", step: 0 });
  });

  it("is none for a template there is not, and that one is forgotten too", () => {
    lookFirstAt("gone");
    expect(firstLook(TEMPLATES)).toBeNull();
    expect(firstLook([{ id: "gone" }])).toBeNull();
  });

  it("is dropped with the window that was open while it was named", () => {
    lookFirstAt("flow-found");
    forgetFirst();
    expect(firstLook(TEMPLATES)).toBeNull();
  });
});
