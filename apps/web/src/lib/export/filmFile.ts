import type { FilmFacts, FilmShape, FilmSize } from "@osionos/draw-engine/types";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";
import type { FilmFormat } from "./boardExport.ts";
import { GIF_RATE, GIF_WIDTH } from "./gif.ts";
import {
  filmFitOf,
  filmFlights,
  filmPlaces,
  placesLengthMs,
  type FilmFits,
  type ScenePlace,
} from "./videoExport.ts";

/**
 * The file a film would be, in one format, before any of it is made: its size, its rate and
 * how long it lasts, the camera's flights between scenes included.
 *
 * **One answer for every asker**: what the panel says the file will be, what is then made
 * (`DrawSurface.svelte` › `readyToFilm`), and the timeline ({@link filmLayout}). The first two were
 * worked out apart, and she was told the size of a video over a GIF, and a length without
 * the flights every new video has.
 */
export interface FilmFile extends FilmSize {
  /** Pictures a second. */
  rate: number;
  lengthMs: number;
}

/** What is asked of the engine: the film's rate, its picture, and a scene laid in it. */
export interface FilmMeasure extends FilmFits {
  filmFacts(): Pick<FilmFacts, "rate">;
  filmSize(shape: FilmShape, shortSide: number, widest?: number, ofScene?: string): FilmSize | null;
}

/** What of the Download rows' picks decides the film's picture, and so the camera's glides. */
type PicturePicks = { shape: FilmShape; side: number };

/** The film's picture, and each scene's place in it; `null` where there is no scene. */
function laidOut(
  engine: FilmMeasure,
  scenes: readonly PlayerScene[],
  picks: PicturePicks,
  widest?: number,
): { size: FilmSize; places: ScenePlace[] } | null {
  const size = engine.filmSize(picks.shape, picks.side, widest, scenes[0]?.frameId);
  if (!size || scenes.length === 0) return null;
  const wayTo = filmFlights((index) => filmFitOf(engine, scenes[index]!.frameId, size), size);
  return { size, places: filmPlaces(scenes, (_, to) => wayTo(to).durationMs) };
}

/** The film along time: how long it is, and where each scene is in it. */
export interface FilmLayout {
  lengthMs: number;
  places: ScenePlace[];
}

/**
 * What the timeline is drawn from: the video's, never the GIF's, whatever format is picked.
 * Its length is the length {@link filmFile} says, being worked out by the same lines.
 */
export function filmLayout(
  engine: FilmMeasure,
  scenes: readonly PlayerScene[],
  picks: PicturePicks,
): FilmLayout | null {
  const film = laidOut(engine, scenes, picks);
  if (!film) return null;
  return {
    lengthMs: placesLengthMs(film.places, engine.filmFacts().rate),
    places: film.places,
  };
}

/**
 * The file `scenes` would make as `format`, or `null` where there is no scene. A GIF is as
 * wide and as fast as a GIF is, whatever size and rate a video would have.
 */
export function filmFile(
  engine: FilmMeasure,
  scenes: readonly PlayerScene[],
  picks: PicturePicks,
  format: FilmFormat,
): FilmFile | null {
  const gif = format === "gif";
  const film = laidOut(engine, scenes, picks, gif ? GIF_WIDTH : undefined);
  if (!film) return null;
  const rate = gif ? GIF_RATE : engine.filmFacts().rate;
  return { ...film.size, rate, lengthMs: placesLengthMs(film.places, rate) };
}
