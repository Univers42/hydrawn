import { rectangleElement, type SceneElement } from "../../board.ts";

/**
 * "A house on a hill": a neutral drawing of the project's own, made the way a cut-out film
 * is — of flat pieces, seventeen of them in one group, and a title of two lines beside it
 * (`docs/reference/playback.md` › "Cut in, bit by bit, uncovered").
 *
 * Nothing in it is animated: no entrance, no rhythm, no act. A spec sets those through
 * the panel, as a person would, and then reads the canvas. Every piece is one flat
 * colour that no other piece has, and its middle is covered by no piece after it, so the
 * colour of that one pixel says whether the piece has been painted.
 */

export type Box = { x: number; y: number; width: number; height: number };

/** The scene's frame, in board units: clear of the panel and the bars at 100%. */
export const SCENE: Box = { x: 440, y: 170, width: 700, height: 440 };
export const SCENE_ID = "scene";

export interface Piece {
  id: string;
  type: "rectangle" | "ellipse" | "diamond";
  box: Box;
  /** Its one flat colour, as `#rrggbb`: no other piece's. */
  colour: string;
}

const piece = (
  id: string,
  type: Piece["type"],
  x: number,
  y: number,
  width: number,
  height: number,
  colour: string,
): Piece => ({ id, type, box: { x, y, width, height }, colour });

/** In the order they are laid down: the ground first, the bird last. */
export const PIECES: readonly Piece[] = [
  piece("ground", "rectangle", 460, 530, 660, 50, "#b2f2bb"),
  piece("wall", "rectangle", 600, 400, 200, 130, "#ffec99"),
  piece("door", "rectangle", 730, 460, 40, 70, "#e8590c"),
  piece("window", "rectangle", 630, 430, 50, 40, "#a5d8ff"),
  piece("roof", "rectangle", 580, 370, 240, 30, "#e03131"),
  piece("chimney", "rectangle", 750, 320, 30, 50, "#868e96"),
  piece("smoke-1", "ellipse", 770, 285, 30, 24, "#dee2e6"),
  piece("smoke-2", "ellipse", 795, 255, 36, 28, "#ced4da"),
  piece("smoke-3", "ellipse", 825, 220, 44, 32, "#adb5bd"),
  piece("sun", "ellipse", 480, 210, 80, 80, "#ffd43b"),
  piece("trunk", "rectangle", 930, 440, 24, 90, "#9c6644"),
  piece("crown", "ellipse", 890, 350, 104, 100, "#2f9e44"),
  piece("cloud", "ellipse", 620, 220, 120, 50, "#d0ebff"),
  piece("post-1", "rectangle", 480, 490, 14, 40, "#f08c00"),
  piece("post-2", "rectangle", 510, 490, 14, 40, "#f59f00"),
  piece("post-3", "rectangle", 540, 490, 14, 40, "#fab005"),
  piece("bird", "diamond", 1060, 330, 50, 30, "#7048e8"),
];

/** The one group all seventeen are in: what a person selects with one click. */
export const GROUP = "house";

/** The title: one text of two lines, each a line box of its own. */
export const TITLE = {
  id: "title",
  lines: ["A HOUSE", "ON A HILL"],
  fontSize: 28,
  /** The engine's line height for the hand-drawn face, as a share of the font size. */
  lineHeight: 1.25,
  x: 890,
  y: 195,
  width: 220,
} as const;

const TITLE_LINE = TITLE.fontSize * TITLE.lineHeight;

/** The box of one line of the title, in board units. */
export const titleLine = (index: number): Box => ({
  x: TITLE.x,
  y: TITLE.y + index * TITLE_LINE,
  width: TITLE.width,
  height: TITLE_LINE,
});

const inScene = (id: string, type: string, box: Box, more: Partial<SceneElement>): SceneElement =>
  ({
    ...rectangleElement(id, box.x, box.y),
    type,
    ...box,
    frameId: SCENE_ID,
    ...more,
  }) as SceneElement;

/** The scene's frame alone, with whatever a spec puts in it. */
export const frame = (): SceneElement =>
  ({
    ...rectangleElement(SCENE_ID, SCENE.x, SCENE.y),
    ...SCENE,
    type: "frame",
    name: "House",
  }) as SceneElement;

/** The house: the frame, its seventeen pieces in one group, and the title. */
export function house(): SceneElement[] {
  return [
    frame(),
    ...PIECES.map((each) =>
      inScene(each.id, each.type, each.box, {
        backgroundColor: each.colour,
        fillStyle: "solid",
        groupIds: [GROUP],
      }),
    ),
    inScene(
      TITLE.id,
      "text",
      { x: TITLE.x, y: TITLE.y, width: TITLE.width, height: TITLE.lines.length * TITLE_LINE },
      {
        text: TITLE.lines.join("\n"),
        originalText: TITLE.lines.join("\n"),
        fontSize: TITLE.fontSize,
        fontFamily: 5,
        textAlign: "left",
        verticalAlign: "top",
      } as Partial<SceneElement>,
    ),
  ];
}

/** One flat card in the scene, by itself: what a spec tells to stay a while and go. */
export const CARD: Piece = piece("card", "rectangle", 620, 300, 240, 160, "#a5d8ff");

export function card(): SceneElement[] {
  return [
    frame(),
    inScene(CARD.id, CARD.type, CARD.box, { backgroundColor: CARD.colour, fillStyle: "solid" }),
  ];
}
