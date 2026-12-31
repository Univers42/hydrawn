import { describe, expect, it } from "vitest";
import { HeldNotes } from "./heldNotes.ts";

const nobody = () => false;

describe("HeldNotes: a sentence for a scene someone else holds", () => {
  it("is written once they let go, once, and as it was typed last", () => {
    const notes = new HeldNotes();
    notes.keep("one", "Bon", "Un.");
    notes.keep("one", "Bonjour.", "Un.");
    expect(
      notes.due(
        (id) => id === "one",
        () => "Un.",
      ),
    ).toEqual([]);
    expect(notes.due(nobody, () => "Un.")).toEqual([{ frameId: "one", note: "Bonjour." }]);
    expect(notes.due(nobody, () => "Un.")).toEqual([]);
  });

  it("can be read while it waits, and no longer once it is written or let go", () => {
    const notes = new HeldNotes();
    expect(notes.waitingFor("one")).toBeUndefined();
    notes.keep("one", "Bonjour.", "Un.");
    expect(notes.waitingFor("one")).toBe("Bonjour.");
    expect(notes.waitingFor("two")).toBeUndefined();
    notes.due(nobody, () => "Un.");
    expect(notes.waitingFor("one")).toBeUndefined();
  });

  it("hands back, once, the words for a scene that is gone, and no others", () => {
    const notes = new HeldNotes();
    notes.keep("one", "Bonjour.", "Un.");
    notes.keep("two", "Salut.", "Deux.");
    const noteOf = (id: string) => (id === "two" ? "Deux." : undefined);
    expect(notes.lost(noteOf)).toEqual(["Bonjour."]);
    expect(notes.lost(noteOf)).toEqual([]);
    expect(notes.waitingFor("two")).toBe("Salut.");
  });

  it("gives way to a sentence whoever held it wrote, and to a scene that is gone", () => {
    const notes = new HeldNotes();
    notes.keep("one", "Bonjour.", "Un.");
    notes.keep("two", "Bonsoir.", "Deux.");
    const now = new Map([["one", "Salut."]]);
    expect(notes.due(nobody, (id) => now.get(id))).toEqual([]);
    expect(
      notes.due(nobody, () => "Un."),
      "and is not kept for later",
    ).toEqual([]);
  });

  it("is let go when she types back what is there, or writes another", () => {
    const notes = new HeldNotes();
    notes.keep("one", "Bonjour.", "Un.");
    notes.keep("one", "Un.", "Un.");
    notes.keep("two", "Bonsoir.", "Deux.");
    notes.drop("two");
    expect(notes.due(nobody, (id) => (id === "one" ? "Un." : "Deux."))).toEqual([]);
  });

  it("is forgotten when nothing will write it any more, and says there was some", () => {
    const notes = new HeldNotes();
    expect(notes.forget()).toBe(false);
    notes.keep("one", "Bonjour.", "Un.");
    expect(notes.forget()).toBe(true);
    expect(notes.due(nobody, () => "Un.")).toEqual([]);
  });
});
