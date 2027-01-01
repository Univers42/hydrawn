import { describe, expect, it } from "vitest";
import { MAX_TITLE_LENGTH, renameBoardSchema } from "@drawnosaurus/contract";
import { nameFrom, renamer } from "./renameTitle.ts";

describe("what a name is made of", () => {
  it("is what was typed, without the spaces round it", () => {
    expect(nameFrom("  Blue boats ", "E2E")).toBe("Blue boats");
  });

  it("is nothing for spaces alone, and for the name it has", () => {
    for (const typed of ["", "   ", "\u00a0\t", "E2E", " E2E  "]) {
      expect(nameFrom(typed, "E2E"), JSON.stringify(typed)).toBeNull();
    }
  });

  it("is cut at the limit, and never in the middle of a sign", () => {
    expect(nameFrom("x".repeat(MAX_TITLE_LENGTH), "E2E")).toBe("x".repeat(MAX_TITLE_LENGTH));
    expect(nameFrom("x".repeat(MAX_TITLE_LENGTH + 1), "E2E")).toBe("x".repeat(MAX_TITLE_LENGTH));
    // A boat is two of the units a length is counted in.
    const over = nameFrom("x".repeat(MAX_TITLE_LENGTH - 1) + "\u{26F5}\u{1F6A2}", "E2E")!;
    expect(over).toBe("x".repeat(MAX_TITLE_LENGTH - 1) + "\u{26F5}");
    const half = nameFrom("x".repeat(MAX_TITLE_LENGTH - 1) + "\u{1F6A2}", "E2E")!;
    expect(half).toBe("x".repeat(MAX_TITLE_LENGTH - 1));
    // Cut on a space: the store would take that off, and the header would then say another.
    expect(nameFrom("x".repeat(MAX_TITLE_LENGTH - 1) + " y", "E2E")).toBe(
      "x".repeat(MAX_TITLE_LENGTH - 1),
    );
  });

  it("is always one the store takes as it is", () => {
    for (const typed of [" a ", "x".repeat(900), "\u{1F6A2}".repeat(150)]) {
      const name = nameFrom(typed, "E2E")!;
      expect(renameBoardSchema.parse({ title: name })).toEqual({ title: name });
    }
  });
});

/** A store that answers when the test says so. */
function slow() {
  const asked: { title: string; kept: () => void; refused: () => void }[] = [];
  return {
    asked,
    write: (title: string) =>
      new Promise<void>((resolve, reject) =>
        asked.push({ title, kept: resolve, refused: () => reject(new Error("no")) }),
      ),
  };
}
const turn = () => new Promise((done) => setTimeout(done));

describe("a rename", () => {
  it("shows at once, and is written", async () => {
    const shown: string[] = [];
    const { asked, write } = slow();
    const rename = renamer({ show: (title) => shown.push(title), write });
    const done = rename("Blue boats", "E2E");
    expect(shown, "before the store has answered").toEqual(["Blue boats"]);
    await turn();
    asked[0]!.kept();
    expect(await done).toBe(true);
    expect(shown).toEqual(["Blue boats"]);
  });

  it("puts the old name back where the store refuses, and says so", async () => {
    const shown: string[] = [];
    const { asked, write } = slow();
    const rename = renamer({ show: (title) => shown.push(title), write });
    const done = rename("Blue boats", "E2E");
    await turn();
    asked[0]!.refused();
    expect(await done).toBe(false);
    expect(shown).toEqual(["Blue boats", "E2E"]);
  });

  it("writes two in the order they were given, and the last is the name", async () => {
    const shown: string[] = [];
    const { asked, write } = slow();
    const rename = renamer({ show: (title) => shown.push(title), write });
    const first = rename("Blue", "E2E");
    const second = rename("Blue boats", "Blue");
    await turn();
    expect(
      asked.map(({ title }) => title),
      "one at a time",
    ).toEqual(["Blue"]);
    asked[0]!.refused();
    expect(await first).toBe(false);
    expect(shown, "the one she has typed since stays up").toEqual(["Blue", "Blue boats"]);
    await turn();
    asked[1]!.refused();
    expect(await second).toBe(false);
    expect(shown.at(-1), "back to the last the store kept").toBe("E2E");
  });
});
