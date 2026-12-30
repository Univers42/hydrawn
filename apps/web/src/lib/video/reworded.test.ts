import { describe, expect, it } from "vitest";
import { followingName, rewordedNotice } from "./reworded.ts";
import { sceneName } from "./script.ts";
import { VIDEO_WORDS_EN, VIDEO_WORDS_FR } from "./words.ts";

const LONG = "Des géomètres parcourent le pays avec leurs instruments, village après village.";

describe("a scene's name when its sentence is corrected", () => {
  it("follows while it is the one the old sentence gave it, cut or whole", () => {
    expect(
      followingName({ name: "On dessine.", scene: { note: "On dessine." } }, "On trace."),
    ).toBe("On trace.");
    expect(followingName({ name: sceneName(LONG), scene: { note: LONG } }, "On trace.")).toBe(
      "On trace.",
    );
    expect(followingName({ name: "On trace.", scene: { note: "On trace." } }, LONG)).toBe(
      sceneName(LONG),
    );
  });

  it("stays when she typed it, when there was no sentence, and when there is none any more", () => {
    expect(
      followingName({ name: "The river", scene: { note: "On dessine." } }, "On trace."),
    ).toBeUndefined();
    expect(followingName({ name: "Frame 1" }, "On trace.")).toBeUndefined();
    expect(followingName({ name: "", scene: { note: " " } }, "On trace.")).toBeUndefined();
    expect(
      followingName({ name: "On dessine.", scene: { note: "On dessine." } }, "  "),
    ).toBeUndefined();
  });
});

describe("what she is told of it", () => {
  const said = { scene: { note: "On dessine." } };
  const voiced = { scene: { note: "On dessine.", voice: { fileId: "a" } } };
  const words = VIDEO_WORDS_EN.kept;

  it("is what became of the words in the picture, then what her voice says", () => {
    expect(rewordedNotice(said, "followed", words)).toBe(
      "Kept. The words in the picture followed.",
    );
    expect(rewordedNotice(said, "own", words)).toBe(
      "Kept. The words in the picture are yours and did not change.",
    );
    expect(rewordedNotice(voiced, "followed", VIDEO_WORDS_FR.kept)).toBe(
      "Gardé. Les mots dans l'image ont suivi. Votre voix dit encore l'ancienne phrase.",
    );
    expect(rewordedNotice(voiced, "untold", words)).toBe("Your voice still says the old sentence.");
  });

  it("is nothing when nothing changed, or when there is nothing to tell", () => {
    expect(rewordedNotice(voiced, null, words)).toBeNull();
    expect(rewordedNotice(said, "untold", words)).toBeNull();
    expect(rewordedNotice({ scene: { voice: { fileId: "a" } } }, "untold", words)).toBeNull();
  });
});
