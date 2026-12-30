import type { FilmCan } from "../export/encoders.ts";
import { filmOffer } from "../export/filmChoice.ts";
import { FILM_WORDS } from "../export/words.ts";
import { BENCH_ANSWERS, type BenchAnswers } from "./words.ts";

/**
 * What the figures of `/bench` mean for the person holding the device: a sentence to each
 * measurement, and what Download will give her here.
 *
 * What Download gives is **asked of the module that decides it** (`export/filmChoice.ts`),
 * with what this browser was seen to make — never worked out a second time, or the page
 * promises what the panel then says it cannot do.
 *
 * Caveat: where a measurement passes from smooth to not is a choice, written below, and not
 * a law: 50 frames a second is what no one notices on a 60 Hz screen, 100 ms is the wait a
 * person sees, and the boards measured are smaller than a large film (`run.ts`).
 */

/** Good, bearable, or bad. */
export type Grade = "good" | "fair" | "poor";

export interface Answer {
  grade: Grade;
  says: string;
}

const graded = (grade: Grade, of: Record<Grade, string>): Answer => ({ grade, says: of[grade] });

const pick = (good: boolean, fair: boolean): Grade => (good ? "good" : fair ? "fair" : "poor");

/** A full board moved and zoomed: how it feels under the hand. */
export function movedAnswer(perSecond: number, words: BenchAnswers = BENCH_ANSWERS): Answer {
  return graded(pick(perSecond >= 50, perSecond >= 24), words.moved);
}

/** Pictures got ready while the page goes on: whether it is felt. */
export function readyAnswer(longestMs: number, words: BenchAnswers = BENCH_ANSWERS): Answer {
  return graded(pick(longestMs <= 100, longestMs <= 300), words.ready);
}

/** The gallery's picture: made in steps so that nobody notices. */
export function thumbnailAnswer(longestMs: number, words: BenchAnswers = BENCH_ANSWERS): Answer {
  return graded(pick(longestMs <= 100, longestMs <= 300), words.thumbnail);
}

/** A film of pictures, played. */
export function playedAnswer(
  seen: { perSecond: number; lateMs: number; boxes: number },
  words: BenchAnswers = BENCH_ANSWERS,
): Answer {
  const whole = seen.boxes === 0;
  return graded(
    pick(
      whole && seen.perSecond >= 50 && seen.lateMs <= 100,
      whole && seen.perSecond >= 24 && seen.lateMs <= 500,
    ),
    words.played,
  );
}

/** A minute of video made here, in seconds. */
export function exportAnswer(seconds: number, words: BenchAnswers = BENCH_ANSWERS): Answer {
  return graded(pick(seconds <= 60, seconds <= 240), words.exported);
}

/**
 * What she gets here, in sentences: the file Download makes of a drawing with her voice on
 * it, and whether she can record that voice.
 */
export function deviceAnswers(
  can: FilmCan,
  recorder: { video: boolean; voice: boolean },
  words: BenchAnswers = BENCH_ANSWERS,
): Answer[] {
  const narrated = { voices: 1, onTheWay: [], barred: () => 0 };
  const offer = filmOffer(can, { format: null }, narrated, recorder.video, FILM_WORDS);
  const file: Answer =
    offer?.voiced && offer.format === "mp4"
      ? { grade: "good", says: words.file.mp4 }
      : offer?.voiced
        ? { grade: "fair", says: words.file.webm }
        : offer?.record
          ? { grade: "fair", says: words.file.recorded }
          : { grade: "poor", says: words.file.none };
  const voice: Answer = recorder.voice
    ? { grade: "good", says: words.voice.records }
    : { grade: "fair", says: words.voice.brings };
  return [file, voice];
}
