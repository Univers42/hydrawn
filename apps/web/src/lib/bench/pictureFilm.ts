/**
 * A film made of pictures, generated: the weight of a board somebody really made, with
 * nothing of anybody's in it.
 *
 * The board the budgets were first measured on is private (a study of a finished film:
 * 529 elements, about 490 of them vector pictures, 80 MB of JSON). This is its shape and
 * weight from a seed: scenes that are frames six to a row, each holding pictures that cut
 * in one after another, every picture an SVG of filled regions as a trace is
 * (`docs/reference/vectorize.md` › "One vector picture"). The same seed is the same board,
 * byte for byte, on every machine.
 *
 * Here, in the app, because two things open it: the browser budgets (`e2e/filmBudget.spec.ts`,
 * through `e2e/pictureFilm.ts`) and the `/bench` page, which measures the same board on
 * the device in a person's hand. Nothing in it touches the DOM or node.
 */

/** A stored element, as much as the film writes of one. */
export interface FilmElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  frameId?: string | null;
  [field: string]: unknown;
}

export interface PictureFilmOptions {
  /** How many scenes. */
  scenes: number;
  /** How many pictures each scene holds. */
  pictures: number;
  /** How many filled regions a picture has: about 220 characters of `data:` URL each. */
  regions: number;
  /** How long each scene stays, in milliseconds. Never on the 60 Hz grid by accident. */
  holdMs: number;
  /**
   * How long after the one before it each picture of a scene cuts in. The last must be in
   * 400 ms before `holdMs`: a scene is never over sooner than that after the last thing
   * that happens once in it (`scene/rig.rs` › `ACTED_HOLD_MS`), so it would be made longer.
   */
  stepMs: number;
}

export interface PictureFilm {
  elements: FilmElement[];
  /** The frames, in the order they are played. */
  frameIds: string[];
  /** Each scene's pictures, in the order they cut in. */
  pictureIds: string[][];
  /** The length of the document as JSON, in characters. */
  bytes: number;
  options: PictureFilmOptions;
}

/** The study's film in weight: 35 scenes, 490 pictures of about 163 kB, 80 MB. */
export const STUDY_WEIGHT: PictureFilmOptions = {
  scenes: 35,
  pictures: 14,
  regions: 735,
  holdMs: 960,
  stepMs: 40,
};

/** The board a budget opens: 308 of the same pictures, 50 MB. */
export const FIFTY_MEGABYTES: PictureFilmOptions = { ...STUDY_WEIGHT, scenes: 22 };

export const SCENE_WIDTH = 960;
export const SCENE_HEIGHT = 540;
const ACROSS = 6;
const APART_X = 1200;
const APART_Y = 760;

/** A seeded generator (a linear congruential one), so a board is the same every run. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * A vector picture as a trace writes one: `regions` filled shapes and no line, on a
 * canvas of `width` by `height`. The first region is the whole picture in one flat colour,
 * so where a picture is painted there is ink everywhere in its box and a probe can tell a
 * picture from the faint outline the engine paints while one is not ready.
 */
export function vectorPicture(seed: number, regions: number, width = 320, height = 180): string {
  const next = seeded(seed);
  const tone = (): string => {
    const value = 40 + Math.floor(next() * 150);
    return `rgb(${value},${(value * 7) % 200},${(value * 13) % 200})`;
  };
  let body = `<rect width="${width}" height="${height}" fill="${tone()}"/>`;
  for (let region = 1; region < regions; region += 1) {
    const cx = next() * width;
    const cy = next() * height;
    const radius = 4 + next() * 22;
    let path = "";
    for (let corner = 0; corner < 10; corner += 1) {
      const angle = (corner / 10) * Math.PI * 2;
      const reach = radius * (0.6 + next() * 0.6);
      const x = (cx + Math.cos(angle) * reach).toFixed(2);
      const y = (cy + Math.sin(angle) * reach).toFixed(2);
      path += `${corner === 0 ? "M" : "L"}${x} ${y}`;
    }
    body += `<path d="${path}Z" fill="${tone()}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
  // The picture is ASCII, so `btoa` is the whole of base64 here, in a browser and in node.
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const STORED = {
  angle: 0,
  strokeColor: "#1e1e1e",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 0,
  opacity: 100,
  roundness: null,
  seed: 1,
  groupIds: [],
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
};

/**
 * The film. Scene `s` is the frame `scene-<s>`; its pictures are `scene-<s>-p<k>`, laid
 * out to cover the frame between them, the first there from the scene's first moment and
 * each one after it cutting in `stepMs` later — two acts each, as the study's builders
 * typed them: hidden from the first moment, shown at its own.
 */
export function pictureFilm(options: PictureFilmOptions): PictureFilm {
  const frames: FilmElement[] = [];
  const pictures: FilmElement[] = [];
  const frameIds: string[] = [];
  const pictureIds: string[][] = [];
  const columns = Math.ceil(Math.sqrt(options.pictures * (SCENE_WIDTH / SCENE_HEIGHT)));
  const rows = Math.ceil(options.pictures / columns);
  const cellWidth = SCENE_WIDTH / columns;
  const cellHeight = SCENE_HEIGHT / rows;
  for (let scene = 0; scene < options.scenes; scene += 1) {
    const frameId = `scene-${scene}`;
    const left = (scene % ACROSS) * APART_X;
    const top = Math.floor(scene / ACROSS) * APART_Y;
    frameIds.push(frameId);
    frames.push({
      ...STORED,
      id: frameId,
      type: "frame",
      x: left,
      y: top,
      width: SCENE_WIDTH,
      height: SCENE_HEIGHT,
      name: `Scene ${scene + 1}`,
      pathStep: scene,
      scene: { hold: options.holdMs, transition: "cut", instant: true },
    });
    const ids: string[] = [];
    for (let picture = 0; picture < options.pictures; picture += 1) {
      const id = `${frameId}-p${picture}`;
      ids.push(id);
      const at = picture * options.stepMs;
      pictures.push({
        ...STORED,
        id,
        type: "image",
        x: left + (picture % columns) * cellWidth,
        y: top + Math.floor(picture / columns) * cellHeight,
        width: cellWidth,
        height: cellHeight,
        frameId,
        enter: { kind: "none" },
        ...(at > 0
          ? {
              acts: [
                { at: 0, over: 0, seen: false },
                { at, over: 0 },
              ],
            }
          : {}),
        dataUrl: vectorPicture(scene * 1000 + picture + 1, options.regions),
      });
    }
    pictureIds.push(ids);
  }
  // A frame's children come before it in the stack, as the engine keeps them.
  const elements = frameIds.flatMap((frameId, scene) => [
    ...pictures.filter((picture) => picture.frameId === frameId),
    frames[scene]!,
  ]);
  return { elements, frameIds, pictureIds, bytes: JSON.stringify(elements).length, options };
}
