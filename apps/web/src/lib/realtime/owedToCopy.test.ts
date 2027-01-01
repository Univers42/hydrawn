import { describe, expect, it } from "vitest";
import { OwedToCopy } from "./owedToCopy.ts";

function setup(saved: boolean) {
  const state = { saved, told: 0 };
  const owed = new OwedToCopy({
    isSaved: () => state.saved,
    announce: () => (state.told += 1),
  });
  return { owed, state };
}

const turn = () => Promise.resolve();

describe("what the room is owed of the stored copy", () => {
  it("is announced at once when the save landed before the debt", async () => {
    const { owed, state } = setup(true);
    owed.note();
    await turn();
    expect(state.told).toBe(1);
    owed.saved();
    expect(state.told, "and not again at the next save").toBe(1);
  });

  it("is announced once for all that one send kept back", async () => {
    const { owed, state } = setup(true);
    owed.note();
    owed.note();
    owed.note();
    await turn();
    expect(state.told).toBe(1);
  });

  it("waits for the save while the copy lacks an edit", async () => {
    const { owed, state } = setup(false);
    owed.note();
    await turn();
    expect(state.told, "told to read a copy without it").toBe(0);
    state.saved = true;
    owed.saved();
    expect(state.told).toBe(1);
  });

  it("is nothing when nothing is owed", () => {
    const { owed, state } = setup(true);
    owed.saved();
    expect(state.told).toBe(0);
  });
});
