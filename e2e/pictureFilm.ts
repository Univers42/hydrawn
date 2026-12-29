import { createServer } from "node:http";
import { expect, type Page } from "@playwright/test";
import {
  pictureFilm as generatedFilm,
  type PictureFilmOptions,
} from "../apps/web/src/lib/bench/pictureFilm.ts";
import { openBoard, type Board, type SceneElement } from "./board.ts";

/**
 * The generated film of pictures (`apps/web/src/lib/bench/pictureFilm.ts`, where `/bench`
 * reads it too), as the browser specs open it.
 */
export {
  FIFTY_MEGABYTES,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  STUDY_WEIGHT,
  vectorPicture,
  type PictureFilmOptions,
} from "../apps/web/src/lib/bench/pictureFilm.ts";

export interface PictureFilm {
  elements: SceneElement[];
  /** The frames, in the order they are played. */
  frameIds: string[];
  /** Each scene's pictures, in the order they cut in. */
  pictureIds: string[][];
  /** The length of the document as JSON, in characters. */
  bytes: number;
  options: PictureFilmOptions;
}

export function pictureFilm(options: PictureFilmOptions): PictureFilm {
  const film = generatedFilm(options);
  return { ...film, elements: film.elements as SceneElement[] };
}

/** How many elements the board holds, counted in the page: the document stays there. */
export const countOnBoard = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const file = JSON.parse(window.__drawEngine!.exportJson()) as {
      elements?: { isDeleted?: boolean }[];
    };
    return (file.elements ?? []).filter((element) => !element.isDeleted).length;
  });

/**
 * The board, opened with the film on it, however large the document is.
 *
 * `openBoard` answers the board's GET with `route.fulfill`, and Playwright sends that body
 * to the browser as one message over the devtools pipe, base64, which the browser refuses
 * past 100 MB — and which is slow long before that, where `openBoard` gives the canvas
 * five seconds to appear. So the film is served by a real HTTP server beside the test and
 * the board's GET is sent on to it: the app's own fetch, its own load path, a real
 * response, and a minute for a slow machine to get through it.
 */
export async function openFilm(
  page: Page,
  film: PictureFilm,
  slug = "picture-film",
): Promise<Board> {
  const body = Buffer.from(
    JSON.stringify({
      slug,
      title: "E2E",
      scene: { type: "osidraw", version: 1, source: "e2e", elements: film.elements },
    }),
    "utf8",
  );
  const server = createServer((request, response) => {
    response.writeHead(200, {
      "content-type": "application/json",
      "content-length": String(body.length),
      "access-control-allow-origin": request.headers.origin ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "*",
    });
    response.end(request.method === "GET" ? body : undefined);
  });
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  const { port } = server.address() as { port: number };
  page.once("close", () => server.close());
  // The routes, the realtime stub and the fonts, on an empty board; then the same board
  // again, its GET sent on to the server (the route said last is asked first).
  const board = await openBoard(page, slug);
  await page.route(`**/v1/boards/${slug}`, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.continue({ url: `http://127.0.0.1:${port}/board` });
  });
  await page.reload();
  await expect(board.canvas).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => window.__drawEngine !== undefined, undefined, {
    timeout: 60_000,
  });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  await expect
    .poll(() => countOnBoard(page), {
      message: "every element of the film is on the board",
      timeout: 60_000,
    })
    .toBe(film.elements.length);
  return board;
}
