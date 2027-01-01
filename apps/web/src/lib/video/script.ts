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

/** How much of a sentence's end is read for an abbreviation, which is short. */
const END_LENGTH = 24;

/** Whether a sentence whose last characters are `end` stops on an abbreviation or an initial. */
function endsOnAbbreviation(end: string): boolean {
  const word = end.trimEnd().split(/\s/u).at(-1) ?? "";
  if (word.length < 2 || !word.endsWith(".")) return false;
  const last = word.slice(0, -1);
  // An initial: "J. Dupont". One capital letter and its full stop.
  if (/^\p{Lu}$/u.test(last)) return true;
  return NOT_AN_END.has(last.toLowerCase());
}

/** A word that ends a sentence: its stop, and the marks that close after it. */
const ENDS = /[.!?…]["»”)\]]*$/u;

/** `text` cut where a word that ends a sentence is followed by a space and another word. */
function cutAfterEnds(text: string): string[] {
  const pieces = [""];
  let ended = false;
  // Each word with the space after it, and the space before the first, as the browser's
  // own pieces have.
  for (const [word] of text.matchAll(/(?:^\s+)|(?:\S+\s*)/gu)) {
    if (ended) pieces.push(word);
    else pieces.push(pieces.pop()! + word);
    ended = ENDS.test(word.trimEnd());
  }
  return pieces;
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
      sentences: cutAfterEnds,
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

/**
 * A quotation's closing mark at the head of a piece, with the space it is set off by.
 *
 * French writes « Elle va tomber. » with a space inside each mark, and to the browser's
 * rules a full stop and a space end a sentence whatever comes next: the mark was cut from
 * the words it closes and began the next scene. A `»` that closes stands apart from what
 * follows it; one with a word right after it opens a German quotation, and is left.
 */
const CLOSING = /^\s*»(?=[\s\p{P}]|$)/u;
/** What goes on with the sentence before it: a small letter, or a comma and its like. */
const GOES_ON = /^\s*[\p{Ll},;:)]/u;

/**
 * One line of the script as its sentences: an abbreviation joined back to what follows it,
 * and a closing mark to what it closes — with the rest of the sentence, when « Fuyez ! »
 * is not the end of it.
 */
function sentencesOf(line: string, segments: Segments): string[] {
  const out: string[] = [];
  // The end of the last one, kept beside it: looked up in the whole, a line of 70,000
  // initials, which is one sentence, was read from its start at each and took two seconds.
  let end = "";
  const begin = (text: string) => {
    out.push(text);
    end = text.slice(-END_LENGTH);
  };
  const goOn = (text: string) => {
    out.push(out.pop()! + text);
    end = (end + text).slice(-END_LENGTH);
  };
  let open = false;
  for (const piece of segments.sentences(line)) {
    const mark = out.length > 0 ? CLOSING.exec(piece)?.[0] : undefined;
    let rest = piece;
    if (mark !== undefined) {
      goOn(mark);
      rest = piece.slice(mark.length);
      open = GOES_ON.test(rest);
    }
    if (rest.trim() !== "") {
      if (open) goOn(rest);
      else begin(rest);
      open = false;
    }
    open ||= endsOnAbbreviation(end);
  }
  return out;
}

/** What a name cut short does not end on: a space, a stop, a dash. */
const LOOSE = /[\s,;:.!?…-]/u;

/**
 * What a scene is called: its sentence, cut at a word once it is past `NAME_LENGTH`. Her
 * own words, so the list of scenes reads as her script does in any language.
 */
export function sceneName(note: string): string {
  const flat = note.replace(/\s+/gu, " ").trim();
  if (flat.length <= NAME_LENGTH) return flat;
  const cut = flat.slice(0, NAME_LENGTH + 1);
  const at = cut.lastIndexOf(" ");
  let end = at > 0 ? at : NAME_LENGTH;
  while (end > 0 && LOOSE.test(cut.charAt(end - 1))) end -= 1;
  return `${cut.slice(0, end)}…`;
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
  /** What it shows, in the maker's own words: the frame's `text` (`engine.setSceneAbout`). */
  about: string;
  /** How long it lasts, its drawing and its hold, by the engine's plan. */
  lengthMs: number;
}

/**
 * The board's scenes in the order they are played, each with its sentence and its length.
 * `stops` is the path's order, `elements` has each frame's words, and `plan` is the
 * engine's `scenePlan()`: nothing here works a length out.
 */
export function scriptRows(
  stops: ReadonlyArray<{ frameId: string | null; name: string }>,
  elements: ReadonlyArray<{ id: string; text?: string; scene?: { note?: string } | null }>,
  plan: ReadonlyArray<{ frameId: string; drawMs: number; holdMs: number }>,
): ScriptRow[] {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const lengths = new Map(plan.map((scene) => [scene.frameId, scene.drawMs + scene.holdMs]));
  return stops.flatMap((stop) =>
    stop.frameId === null
      ? []
      : [
          {
            frameId: stop.frameId,
            name: stop.name,
            note: byId.get(stop.frameId)?.scene?.note ?? "",
            about: byId.get(stop.frameId)?.text ?? "",
            lengthMs: lengths.get(stop.frameId) ?? 0,
          },
        ],
  );
}

/** The scenes' lengths added up. The flights between them are the camera's, and not in it. */
export function scriptTotal(rows: readonly ScriptRow[]): number {
  return rows.reduce((sum, row) => sum + row.lengthMs, 0);
}
