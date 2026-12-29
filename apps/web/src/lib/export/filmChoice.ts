import {
  FILM_SHAPES,
  type FilmFacts,
  type FilmRate,
  type FilmShape,
  type FilmSize,
} from "@osionos/draw-engine/types";
import type { FilmFormat } from "./boardExport.ts";
import type { FilmCan } from "./encoders.ts";
import type { FilmState } from "./filmDownload.ts";
import type { FilmWords } from "./words.ts";

/**
 * What Download will do, worked out before it does it: which file, whether her voice is in
 * it, and what she is told. **Nothing is ever silent by accident**: where this browser
 * cannot put the voice in the file she chose, the button that makes one says so.
 *
 * Pure: what the browser can do (`encoders.ts` › `filmCan`), what the board holds and what
 * she picked come in, and a plan of the panel's rows and sentences comes out.
 */

/** The short side of the picture, in pixels. */
export const FILM_SIDES = [720, 1080] as const;
export type FilmSide = (typeof FILM_SIDES)[number];

/** What she picks for the file, kept in this browser. The rate and the paper are the board's. */
export interface FilmPicks {
  /** `null`: the best this browser makes for this board. */
  format: FilmFormat | null;
  shape: FilmShape;
  side: FilmSide;
}

export const FIRST_PICKS: FilmPicks = { format: null, shape: "scenes", side: 1080 };

const PICKS_KEY = "drawnosaurus:filmPicks";

export function readPicks(storage: Pick<Storage, "getItem"> | null | undefined): FilmPicks {
  try {
    const kept = JSON.parse(storage?.getItem(PICKS_KEY) ?? "null") as Partial<FilmPicks> | null;
    const one = <T>(list: readonly T[], value: unknown, first: T): T =>
      list.includes(value as T) ? (value as T) : first;
    return {
      format: one<FilmFormat | null>(["mp4", "webm", "gif"], kept?.format, FIRST_PICKS.format),
      shape: one(FILM_SHAPES, kept?.shape, FIRST_PICKS.shape),
      side: one<FilmSide>(FILM_SIDES, kept?.side, FIRST_PICKS.side),
    };
  } catch {
    return FIRST_PICKS;
  }
}

/** A convenience, never a failure: a full or refused store changes nothing she sees. */
export function keepPicks(
  storage: Pick<Storage, "setItem"> | null | undefined,
  picks: FilmPicks,
): void {
  try {
    storage?.setItem(PICKS_KEY, JSON.stringify(picks));
  } catch {
    // Private mode, a full disk, a blocked store.
  }
}

/** What the board holds, for {@link filmOffer}. */
export interface FilmBoard {
  /** How many scenes have a voice, its sound here or still on its way. */
  voices: number;
  /** The scenes whose voice has not reached this device, by number, from 1. */
  onTheWay: readonly number[];
  /** Scenes of another shape than the picture. */
  barred: number;
}

/**
 * What the Download rows are handed, and what each does: whoever holds the board
 * (`DrawSurface.svelte`) makes it, and the rows only show and forward
 * (`draw-chrome/PanelDownload.svelte`).
 */
export interface DownloadHost {
  film: FilmState;
  /** What the film is made with, as the board says it. */
  facts: FilmFacts;
  /** The picture, for the shape and the size picked. */
  size: FilmSize | null;
  /** How long the scenes last in all, their flights left out. */
  lengthMs: number;
  board: FilmBoard;
  /** Whether the live recorder records here. */
  canRecord: boolean;
  /** The rows are shown: the browser may be asked what it makes. */
  onAsk: () => void;
  onPick: (patch: Partial<FilmPicks>) => void;
  onFilm: (patch: { rate?: FilmRate; paper?: string | null }) => void;
  onMake: (format: FilmFormat, voiced: boolean, withoutUnheard: boolean) => void;
  /** Plays the video and records it, her voice in it. */
  onRecord: () => void;
}

export interface FilmOffer {
  /** What can be made here, best first. */
  formats: FilmFormat[];
  /** The one that will be. */
  format: FilmFormat;
  /** Whether her voice is in it. */
  voiced: boolean;
  /**
   * Whether this makes a file without a voice the board has, so that the button has to say
   * so. Never for a GIF, which nobody expects to speak.
   */
  silent: boolean;
  /** Whether the live recorder is the way to a file with her voice in it. */
  record: boolean;
  /** What she is told, before the first picture. */
  says: string[];
}

/** What Download offers, or `null` when this browser has not answered yet. */
export function filmOffer(
  can: FilmCan | null,
  picks: Pick<FilmPicks, "format">,
  board: FilmBoard,
  canRecord: boolean,
  words: FilmWords,
): FilmOffer | null {
  if (!can) return null;
  const videos = (["mp4", "webm"] as const).filter((format) => can[format].pictures);
  const formats: FilmFormat[] = [...videos, "gif"];
  const speaking = videos.filter((format) => can[format].sound);
  const best = (board.voices > 0 ? speaking[0] : undefined) ?? videos[0] ?? "gif";
  const format = picks.format !== null && formats.includes(picks.format) ? picks.format : best;
  const voiced = board.voices > 0 && format !== "gif" && can[format].sound;
  const silent = board.voices > 0 && format !== "gif" && !voiced;

  const says: string[] = [];
  if (videos.length === 0) says.push(words.noVideo);
  if (silent) {
    says.push(
      speaking[0]
        ? words.soundIn(words.formats[format], words.formats[speaking[0]])
        : words.noSound,
    );
    if (!speaking[0]) says.push(canRecord ? words.recordInstead : words.elsewhere);
  }
  if (format === "gif" && board.voices > 0) says.push(words.gifSilent);
  // A WebM where an MP4 was to be had is her choice; where it was not, she is told.
  if (format === "webm" && !(can.mp4.pictures && (can.mp4.sound || board.voices === 0))) {
    says.push(words.webmWhy);
  }
  if (board.barred > 0) says.push(words.barred(board.barred));
  if (voiced && board.onTheWay.length > 0) says.push(words.onTheWay(board.onTheWay));
  return { formats, format, voiced, silent, record: silent && !speaking[0] && canRecord, says };
}

/** The most a GIF is wide: it is a picture for a chat, and it grows with every pixel. */
export const GIF_WIDTH = 480;

/**
 * The short side to ask the engine for, for a GIF of the shape `size` is: what makes it no
 * wider than {@link GIF_WIDTH}.
 */
export function gifSide(size: { width: number; height: number }): number {
  return Math.min(size.width, size.height) * Math.min(1, GIF_WIDTH / size.width);
}
