import { describe, expect, it } from "vitest";
import type { FilmCan } from "./encoders.ts";
import {
  FIRST_PICKS,
  filmOffer,
  gifSide,
  keepPicks,
  readPicks,
  type FilmBoard,
} from "./filmChoice.ts";
import { FILM_WORDS_EN, FILM_WORDS_FR } from "./words.ts";

const both = { pictures: true, sound: true };
const mute = { pictures: true, sound: false };
const none = { pictures: false, sound: false };

/** Chrome on a Mac or a PC; Chrome on Linux; Firefox; Safari before 26; one with nothing. */
const CHROME: FilmCan = { mp4: both, webm: both };
const LINUX: FilmCan = { mp4: mute, webm: both };
const FIREFOX: FilmCan = { mp4: mute, webm: both };
const OLD_SAFARI: FilmCan = { mp4: mute, webm: mute };
const NOTHING: FilmCan = { mp4: none, webm: none };

const board = (more: Partial<FilmBoard> = {}): FilmBoard => ({
  voices: 3,
  onTheWay: [],
  barred: 0,
  ...more,
});
const silentBoard = board({ voices: 0 });
const offer = (
  can: FilmCan,
  format: "mp4" | "webm" | "gif" | null,
  of = board(),
  canRecord = true,
) => filmOffer(can, { format }, of, canRecord, FILM_WORDS_EN)!;

describe("filmOffer", () => {
  it("waits for the browser's answer", () => {
    expect(filmOffer(null, FIRST_PICKS, board(), true, FILM_WORDS_EN)).toBeNull();
  });

  it("is an MP4 with her voice wherever there is one to be had, and says nothing", () => {
    expect(offer(CHROME, null)).toMatchObject({
      format: "mp4",
      voiced: true,
      silent: false,
      says: [],
    });
    expect(offer(CHROME, "webm")).toMatchObject({ format: "webm", voiced: true, says: [] });
  });

  it("is a WebM with her voice where an MP4 would have none, and says which and why", () => {
    for (const can of [LINUX, FIREFOX]) {
      const made = offer(can, null);
      expect(made).toMatchObject({ format: "webm", voiced: true, silent: false });
      expect(made.says).toEqual([FILM_WORDS_EN.webmWhy]);
    }
    // With nothing said on the board there is nothing to lose: an MP4.
    expect(offer(LINUX, null, silentBoard)).toMatchObject({
      format: "mp4",
      silent: false,
      says: [],
    });
  });

  it("never makes a silent file without the button saying so", () => {
    const made = offer(LINUX, "mp4");
    expect(made).toMatchObject({ format: "mp4", voiced: false, silent: true, record: false });
    expect(made.says).toEqual([
      "This browser cannot put sound in an MP4. Choose WebM: it will have your voice in it.",
    ]);
    for (const can of [CHROME, LINUX, FIREFOX, OLD_SAFARI, NOTHING]) {
      for (const format of ["mp4", "webm", "gif", null] as const) {
        const each = offer(can, format);
        expect(each.voiced || each.silent || each.format === "gif", JSON.stringify(each)).toBe(
          true,
        );
        if (!each.voiced) expect(each.says.length, "and she is told").toBeGreaterThan(0);
      }
    }
  });

  it("sends her to the live recorder where no file made here can speak", () => {
    const made = offer(OLD_SAFARI, null);
    expect(made).toMatchObject({ silent: true, record: true });
    expect(made.says).toEqual([FILM_WORDS_EN.noSound, FILM_WORDS_EN.recordInstead]);
    // And elsewhere, when this browser cannot record either.
    const stuck = offer(OLD_SAFARI, null, board(), false);
    expect(stuck.record).toBe(false);
    expect(stuck.says).toEqual([FILM_WORDS_EN.noSound, FILM_WORDS_EN.elsewhere]);
    expect(offer(OLD_SAFARI, null, silentBoard)).toMatchObject({ silent: false, says: [] });
  });

  it("is a GIF where there is no encoder at all, and offers only what can be made", () => {
    const made = offer(NOTHING, "mp4", silentBoard);
    expect(made.formats).toEqual(["gif"]);
    expect(made.format).toBe("gif");
    expect(made.says).toEqual([FILM_WORDS_EN.noVideo]);
  });

  it("says how many scenes get bars, and whose voice is not here yet", () => {
    const made = offer(CHROME, null, board({ barred: 2, onTheWay: [3, 5] }));
    expect(made.says).toEqual([
      "2 scenes are of another shape. They are shown whole, with paper on either side.",
      "The voice of scenes 3 and 5 has not reached this device yet. Wait for it, or the video will not have it.",
    ]);
  });
});

describe("what she picked", () => {
  it("is kept in this browser, and anything unreadable is the first proposal", () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
    expect(readPicks(storage)).toEqual(FIRST_PICKS);
    const picks = { format: "webm", shape: "vertical", side: 720 } as const;
    keepPicks(storage, picks);
    expect(readPicks(storage)).toEqual(picks);
    for (const key of kept.keys()) kept.set(key, '{"format":"avi","shape":1,"side":99}');
    expect(readPicks(storage)).toEqual(FIRST_PICKS);
    for (const key of kept.keys()) kept.set(key, "{");
    expect(readPicks(storage)).toEqual(FIRST_PICKS);
    expect(readPicks(undefined)).toEqual(FIRST_PICKS);
  });

  it("asks for a GIF no wider than a chat wants", () => {
    expect(gifSide({ width: 1920, height: 1080 })).toBe(270);
    expect(gifSide({ width: 1080, height: 1920 })).toBe(480);
    expect(gifSide({ width: 400, height: 300 })).toBe(300);
  });
});

describe("the words", () => {
  /** Every sentence a language says, its functions called with the same values. */
  const said = (words: typeof FILM_WORDS_EN): string[] => {
    const args: Record<string, unknown[]> = {
      facts: [1080, 1920, "0:42", "with"],
      paperNamed: [2, "#fff"],
      soundIn: ["MP4", "WebM"],
      onTheWay: [[1, 2, 3]],
      unheard: [[2]],
      refused: ["MP4", "sound"],
      failed: ["x"],
      making: ["MP4"],
      barred: [2],
    };
    return Object.entries(words).flatMap(([key, value]) => {
      if (typeof value === "string") return [value];
      if (typeof value === "function") {
        return args[key] ? [(value as (...given: unknown[]) => string)(...args[key])] : [];
      }
      return key === "formats" ? [] : Object.values(value as Record<string, string>);
    });
  };

  it("are all there in French, and none left in English", () => {
    const [english, french] = [said(FILM_WORDS_EN), said(FILM_WORDS_FR)];
    expect(french).toHaveLength(english.length);
    french.forEach((sentence, index) => {
      expect(sentence.trim()).not.toBe("");
      expect(sentence, `"${english[index]}" is left in English`).not.toBe(english[index]);
    });
  });
});
