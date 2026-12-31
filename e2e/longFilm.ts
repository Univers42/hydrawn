import { rectangleElement, type SceneElement } from "./board.ts";

/**
 * A made-up film of many light scenes, for what a picture of it costs from the first scene
 * to the last (`longFilm.spec.ts`).
 *
 * Every scene holds the same things at the same places: a figure whose body bobs with an arm
 * and a hand pinned to it, one after the other, a sun that spins, a cart an act takes across,
 * and a ground that does nothing. So whatever is different between two of them is the film's
 * doing and not the scene's. They stand well apart, in rows, as scenes made one after
 * another do.
 */

/** What moves in each scene: the body, the arm, the hand, the sun and the cart. */
export const MOVERS_A_SCENE = 5;
const WIDTH = 960;
const HEIGHT = 540;
const A_ROW = 6;
const COLOURS = ["#a5d8ff", "#ffc9c9", "#b2f2bb", "#ffec99", "#d0bfff"] as const;

export const sceneId = (index: number): string => `scene-${index}`;

function sceneOf(index: number): SceneElement[] {
  const left = (index % A_ROW) * WIDTH * 2;
  const top = Math.floor(index / A_ROW) * HEIGHT * 2;
  const held = (
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
    more: Partial<SceneElement> = {},
  ): SceneElement => ({
    ...rectangleElement(`${name}-${index}`, left + x, top + y),
    width,
    height,
    backgroundColor: COLOURS[index % COLOURS.length]!,
    fillStyle: "solid",
    roughness: 0,
    frameId: sceneId(index),
    enter: { kind: "none" },
    ...more,
  });
  return [
    {
      ...rectangleElement(sceneId(index), left, top),
      type: "frame",
      width: WIDTH,
      height: HEIGHT,
      name: sceneId(index),
      pathStep: index,
      scene: { hold: 400, transition: "cut" },
    },
    held("ground", 20, 470, 920, 40),
    held("body", 200, 180, 90, 200, { motion: [{ kind: "bob" }] }),
    held("arm", 280, 220, 120, 24, { joint: { x: 0, y: 12, to: `body-${index}` } }),
    held("hand", 390, 212, 40, 40, { joint: { x: 0, y: 20, to: `arm-${index}` } }),
    held("sun", 760, 60, 90, 90, { motion: [{ kind: "spin" }] }),
    held("cart", 480, 380, 120, 70, { acts: [{ at: 100, over: 3000, dx: 300 }] }),
  ];
}

/** The film: `count` scenes, played in this order. */
export const longFilm = (count: number): SceneElement[] =>
  Array.from({ length: count }, (_, index) => sceneOf(index)).flat();
