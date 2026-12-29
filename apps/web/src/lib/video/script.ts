/**
 * A script cut into the sentences that become scenes, and what the Script section shows
 * of the scenes a board has.
 *
 * **Where a sentence ends and what a word is are the browser's** (`Intl.Segmenter`): its
 * rules know a French sentence from an English one, and the engine has none. Everything
 * after that is the engine's — the scene's size, where it goes, how long its words come
 * to (`engine.addScenes`, `engine.targetMs`). This module counts, cuts and adds up; it
 * decides no timing.
 *
 * Pure: a text in, sentences out, with the segmenter handed in so a test names its own.
 */

/** One sentence of a script, as `engine.addScenes` takes it. */
export interface Sentence {
  /** The sentence: the scene's note, and its caption. */
  note: string;
  /** How many words it has. */
  words: number;
  /** What the scene is called in the list of scenes. */
  name: string;
}

/** What cuts a script into scenes: where a sentence ends, or where she ends a line. */
export type SplitBy = "sentence" | "line";

/** As much of `Intl.Segmenter` as this needs, so a test can hand in a stand-in. */
export interface Segments {
  sentences: (text: string) => string[];
  words: (text: string) => number;
}

/** A name longer than this is cut at a word, with an ellipsis. */
export const NAME_LENGTH = 32;

/**
 * Words that end in a full stop and end no sentence: a title before a name, and the
 * abbreviations a script is most likely to hold, in French and in English.
 *
 * ponytail: a list, not a rule. The browser's segmenter ends a sentence at "M. Dupont"
 * and at "Dr. Martin" — a full stop and then a capital — and has no list of its own. An
 * abbreviation that is not here ("Mgr.", "av.") before a capital still cuts a sentence
 * in two, and a sentence that really ends on one of these, or on a lone capital ("bloc
 * B."), runs on into the next. The dialog shows every scene before it makes one, and
 * "A scene for each: Line" is the way round both. The upgrade is CLDR's suppression
 * lists, which no browser exposes.
 */
const NOT_AN_END = new Set([
  "m",
  "mm",
  "mme",
  "mmes",
  "mlle",
  "mlles",
  "dr",
  "pr",
  "st",
  "ste",
  "mr",
  "mrs",
  "ms",
  "prof",
  "cf",
  "vs",
]);

/** Whether `piece` ends on an abbreviation or an initial, so the sentence goes on. */
function endsOnAbbreviation(piece: string): boolean {
  // Only its end is looked at: an abbreviation is short, and from the whole piece a run of
  // sixty thousand full stops took four seconds.
  const last = /(\S+)\.\s*$/u.exec(piece.slice(-24))?.[1];
  if (last === undefined) return false;
  // An initial: "J. Dupont". One capital letter and its full stop.
  if (/^\p{Lu}$/u.test(last)) return true;
  return NOT_AN_END.has(last.toLowerCase());
}

/**
 * The browser's own rules, or the nearest thing without them: a sentence ends at `.`,
 * `!`, `?` or `…` followed by a space, and a word is what has a letter or a digit in it.
 * Every current browser has `Intl.Segmenter`; this is for one that does not.
 */
export function browserSegments(locale?: string): Segments {
  const Segmenter = typeof Intl === "undefined" ? undefined : Intl.Segmenter;
  if (!Segmenter) {
    return {
      sentences: (text) => text.split(/(?<=[.!?…]["»”)\]]*)\s+/u),
      words: (text) => text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length,
    };
  }
  const bySentence = new Segmenter(locale, { granularity: "sentence" });
  const byWord = new Segmenter(locale, { granularity: "word" });
  return {
    sentences: (text) => Array.from(bySentence.segment(text), (piece) => piece.segment),
    words: (text) => {
      let count = 0;
      for (const piece of byWord.segment(text)) if (piece.isWordLike) count += 1;
      return count;
    },
  };
}

/** One line of the script as its sentences: abbreviations joined back to what follows. */
function sentencesOf(line: string, segments: Segments): string[] {
  const out: string[] = [];
  let carried = "";
  for (const piece of segments.sentences(line)) {
    carried += piece;
    if (endsOnAbbreviation(carried)) continue;
    out.push(carried);
    carried = "";
  }
  if (carried) out.push(carried);
  return out;
}

/**
 * What a scene is called: its sentence, cut at a word once it is past `NAME_LENGTH`. Her
 * own words, so the list of scenes reads as her script does in any language.
 */
export function sceneName(note: string): string {
  const flat = note.replace(/\s+/gu, " ").trim();
  if (flat.length <= NAME_LENGTH) return flat;
  const cut = flat.slice(0, NAME_LENGTH + 1);
  const at = cut.lastIndexOf(" ");
  return `${cut.slice(0, at > 0 ? at : NAME_LENGTH).replace(/[\s,;:.!?…-]+$/u, "")}…`;
}

/**
 * The scenes a script makes: one for each sentence, or one for each line she wrote. A
 * new line always starts a new scene; blank lines and stray spaces make none.
 */
export function splitScript(text: string, by: SplitBy, segments: Segments): Sentence[] {
  const lines = text
    .replace(/\r\n?/gu, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/gu, " ").trim())
    .filter((line) => line !== "");
  const notes = by === "line" ? lines : lines.flatMap((line) => sentencesOf(line, segments));
  return notes
    .map((note) => note.trim())
    .filter((note) => note !== "")
    .map((note) => ({ note, words: segments.words(note), name: sceneName(note) }));
}

/** A length as a video player writes it: `0:42`, `12:05`. To the second. */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** How long a script comes to before any scene is made: the engine's estimate, summed. */
export function estimate(
  sentences: readonly Sentence[],
  targetMs: (words: number) => number,
): number {
  return sentences.reduce((sum, sentence) => sum + targetMs(sentence.words), 0);
}

/** One scene of the board, as the Script section lists it. */
export interface ScriptRow {
  frameId: string;
  name: string;
  /** What is said over it; empty for a scene nobody gave a sentence. */
  note: string;
  /** How long it lasts, its drawing and its hold, by the engine's plan. */
  lengthMs: number;
}

/**
 * The board's scenes in the order they are played, each with its sentence and its length.
 * `stops` is the path's order, `elements` has each frame's note, and `plan` is the
 * engine's `scenePlan()`: nothing here works a length out.
 */
export function scriptRows(
  stops: ReadonlyArray<{ frameId: string | null; name: string }>,
  elements: ReadonlyArray<{ id: string; scene?: { note?: string } | null }>,
  plan: ReadonlyArray<{ frameId: string; drawMs: number; holdMs: number }>,
): ScriptRow[] {
  const notes = new Map(elements.map((element) => [element.id, element.scene?.note ?? ""]));
  const lengths = new Map(plan.map((scene) => [scene.frameId, scene.drawMs + scene.holdMs]));
  return stops.flatMap((stop) =>
    stop.frameId === null
      ? []
      : [
          {
            frameId: stop.frameId,
            name: stop.name,
            note: notes.get(stop.frameId) ?? "",
            lengthMs: lengths.get(stop.frameId) ?? 0,
          },
        ],
  );
}

/** The scenes' lengths added up. The flights between them are the camera's, and not in it. */
export function scriptTotal(rows: readonly ScriptRow[]): number {
  return rows.reduce((sum, row) => sum + row.lengthMs, 0);
}
