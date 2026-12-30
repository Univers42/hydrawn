import { describe, expect, it } from "vitest";
import type { FilmCan } from "./encoders.ts";
import { FIRST_PICKS, filmOffer, keepPicks, readPicks, type FilmBoard } from "./filmChoice.ts";
import { FILM_WORDS_EN, FILM_WORDS_FR } from "./words.ts";

const both = { pictures: true, sound: true };
const mute = { pictures: true, sound: false };
const none = { pictures: false, sound: false };

/**
 * Chrome on a Mac or a PC; Chrome on Linux, and Firefox on a Mac; Firefox on Linux, with
 * sound for a WebM and pictures for an MP4 and never both; Safari before 26; one with
 * nothing.
 */
const CHROME: FilmCan = { mp4: both, webm: both };
const LINUX: FilmCan = { mp4: mute, webm: both };
const FIREFOX: FilmCan = { mp4: mute, webm: { pictures: false, sound: true } };
const OLD_SAFARI: FilmCan = { mp4: mute, webm: mute };
const NOTHING: FilmCan = { mp4: none, webm: none };

const board = (more: Partial<FilmBoard> = {}): FilmBoard => ({
  voices: 3,
  onTheWay: [],
  barred: () => 0,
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
    const made = offer(LINUX, null);
    expect(made).toMatchObject({ format: "webm", voiced: true, silent: false });
    expect(made.says).toEqual([FILM_WORDS_EN.webmWhy]);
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
    for (const can of [OLD_SAFARI, FIREFOX]) {
      const made = offer(can, null);
      expect(made).toMatchObject({ silent: true, record: true });
      expect(made.says).toEqual([FILM_WORDS_EN.noSound, FILM_WORDS_EN.recordInstead]);
    }
    // And elsewhere, when this browser cannot record either.
    const stuck = offer(OLD_SAFARI, null, board(), false);
    expect(stuck.record).toBe(false);
    expect(stuck.says).toEqual([FILM_WORDS_EN.noSound, FILM_WORDS_EN.elsewhere]);
    expect(offer(OLD_SAFARI, null, silentBoard)).toMatchObject({ silent: false, says: [] });
  });

  it("sends her to the recorder where there is no encoder at all, with her voice or without", () => {
    // The recorder writes an MP4 or a WebM where these encoders write nothing: she was
    // told "only a GIF" a few rows above the button that made her video.
    const voiced = offer(NOTHING, null);
    expect(voiced).toMatchObject({ formats: ["gif"], format: "gif", record: true });
    expect(voiced.says).toEqual([
      FILM_WORDS_EN.noPictures,
      FILM_WORDS_EN.recordInstead,
      FILM_WORDS_EN.gifMade(480, 10),
      FILM_WORDS_EN.gifSilent,
    ]);
    const quiet = offer(NOTHING, null, silentBoard);
    expect(quiet.record).toBe(true);
    expect(quiet.says.slice(0, 2)).toEqual([FILM_WORDS_EN.noPictures, FILM_WORDS_EN.recordQuiet]);
  });

  it("is a GIF where nothing here makes a video, and offers only what can be made", () => {
    const made = offer(NOTHING, "mp4", silentBoard, false);
    expect(made.formats).toEqual(["gif"]);
    expect(made).toMatchObject({ format: "gif", record: false });
    expect(made.says).toEqual([FILM_WORDS_EN.noVideo, FILM_WORDS_EN.gifMade(480, 10)]);
  });

  it("says what a GIF is, and counts the bars of the file that will be made", () => {
    const barred = (format: string) => (format === "gif" ? 1 : 0);
    expect(offer(CHROME, "gif", board({ voices: 0, barred })).says).toEqual([
      "A GIF is at most 480 wide and shows 10 pictures a second, whatever a video is made at.",
      FILM_WORDS_EN.barred(1),
    ]);
    expect(offer(CHROME, "mp4", board({ voices: 0, barred })).says).toEqual([]);
  });

  it("says how many scenes get bars, and whose voice is not here yet", () => {
    const made = offer(CHROME, null, board({ barred: () => 2, onTheWay: [3, 5] }));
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
      done: ["film.mp4", "0:42", "3 MB"],
      gifMade: [480, 10],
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
