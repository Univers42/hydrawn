import { describe, expect, it } from "vitest";
import type { FilmCan } from "../export/encoders.ts";
import {
  deviceAnswers,
  exportAnswer,
  movedAnswer,
  playedAnswer,
  readyAnswer,
  thumbnailAnswer,
} from "./answers.ts";
import { BENCH_ANSWERS_EN as words, BENCH_ANSWERS_FR as french } from "./words.ts";

const can = (mp4: [boolean, boolean], webm: [boolean, boolean]): FilmCan => ({
  mp4: { pictures: mp4[0], sound: mp4[1] },
  webm: { pictures: webm[0], sound: webm[1] },
});
const RECORDS = { video: true, voice: true };

describe("what a device's figures mean", () => {
  it("says what Download gives her there, as Download itself decides it", () => {
    const file = (seen: FilmCan, recorder = RECORDS) => deviceAnswers(seen, recorder)[0]!;
    expect(file(can([true, true], [true, true]))).toEqual({ grade: "good", says: words.file.mp4 });
    expect(file(can([true, false], [true, true])).says).toBe(words.file.webm);
    // Firefox on Linux, and Safari before 26: the recorder is the way.
    expect(file(can([true, false], [false, true])).says).toBe(words.file.recorded);
    expect(file(can([false, false], [false, false])).says).toBe(words.file.recorded);
    const mute = { video: false, voice: false };
    expect(file(can([true, false], [false, true]), mute)).toEqual({
      grade: "poor",
      says: words.file.none,
    });
    expect(deviceAnswers(can([true, true], [true, true]), mute)[1]!.says).toBe(words.voice.brings);
  });

  it("calls a figure good, fair or poor", () => {
    expect([60, 30, 8].map((fps) => movedAnswer(fps).grade)).toEqual(["good", "fair", "poor"]);
    expect([40, 200, 900].map((ms) => readyAnswer(ms).grade)).toEqual(["good", "fair", "poor"]);
    expect([40, 200, 900].map((ms) => thumbnailAnswer(ms).grade)).toEqual(["good", "fair", "poor"]);
    expect([12, 180, 900].map((s) => exportAnswer(s).grade)).toEqual(["good", "fair", "poor"]);
    const played = (perSecond: number, lateMs: number, boxes = 0) =>
      playedAnswer({ perSecond, lateMs, boxes }).grade;
    expect([played(60, 20), played(30, 20), played(60, 300), played(10, 20)]).toEqual([
      "good",
      "fair",
      "fair",
      "poor",
    ]);
    expect(played(60, 0, 1), "an empty box is never good").toBe("poor");
  });

  it("says all of it in French too", () => {
    const flat = (of: object): string[] => Object.values(of).flatMap((each) => Object.values(each));
    const [english, translated] = [flat(words), flat(french)] as [string[], string[]];
    expect(translated).toHaveLength(english.length);
    translated.forEach((sentence, at) => expect(sentence).not.toBe(english[at]));
  });
});
