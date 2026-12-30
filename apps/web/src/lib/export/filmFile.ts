import type { FilmFacts, FilmShape, FilmSize } from "@osionos/draw-engine/types";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";
import type { FilmFormat } from "./boardExport.ts";
import { GIF_RATE, GIF_WIDTH } from "./gif.ts";
import { filmFitOf, filmFlights, filmLengthMs, type FilmFits } from "./videoExport.ts";

/**
 * The file a film would be, in one format, before any of it is made: its size, its rate and
 * how long it lasts, the camera's flights between scenes included.
 *
 * **One answer for two askers**: what the panel says the file will be, and what is then
 * made (`DrawSurface.svelte` › `readyToFilm`). They were worked out apart, and she was told
 * the size of a video over a GIF, and a length without the flights every new video has.
 */
export interface FilmFile extends FilmSize {
  /** Pictures a second. */
  rate: number;
  lengthMs: number;
}

/** What is asked of the engine: the film's rate, its picture, and a scene laid in it. */
export interface FilmMeasure extends FilmFits {
  filmFacts(): Pick<FilmFacts, "rate">;
  filmSize(shape: FilmShape, shortSide: number, widest?: number): FilmSize | null;
}

/**
 * The file `scenes` would make as `format`, or `null` where there is no scene. A GIF is as
 * wide and as fast as a GIF is, whatever size and rate a video would have.
 */
export function filmFile(
  engine: FilmMeasure,
  scenes: readonly PlayerScene[],
  picks: { shape: FilmShape; side: number },
  format: FilmFormat,
): FilmFile | null {
  const gif = format === "gif";
  const size = engine.filmSize(picks.shape, picks.side, gif ? GIF_WIDTH : undefined);
  if (!size || scenes.length === 0) return null;
  const rate = gif ? GIF_RATE : engine.filmFacts().rate;
  const wayTo = filmFlights((index) => filmFitOf(engine, scenes[index]!.frameId, size), size);
  return { ...size, rate, lengthMs: filmLengthMs(scenes, rate, (_, to) => wayTo(to).durationMs) };
}
