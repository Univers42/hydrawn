import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";

/**
 * A board whose texts carry no weight, no letter spacing and no letter width is painted as
 * it was before a text could have any (2026-12-30, `docs/reference/text.md` › Weight,
 * spacing and width): the same calls on the canvas, in the same order, with the same
 * numbers.
 *
 * What is pinned was read off the engine from before the three existed (`ae4856f`), by this
 * same recorder. It is the calls and not the pixels, so it holds whatever the machine's
 * letters look like; the plain letters' pixels are `textStyle.spec.ts`'s first case.
 */

// Each keeps the width it is given, so no number below is a face's own measure.
const text = (id: string, x: number, y: number, more: Record<string, unknown>): SceneElement =>
  ({
    ...rectangleElement(id, x, y),
    type: "text",
    width: 200,
    height: 25,
    fontSize: 20,
    text: id,
    originalText: id,
    strokeColor: "#1e1e1e",
    autoResize: false,
    ...more,
  }) as unknown as SceneElement;

const BOARD: SceneElement[] = [
  text("no family", 0, 0, { width: 90 }),
  text("Excalifont", 0, 40, { fontFamily: 5, lineHeight: 1.25 }),
  text("two\nlines", 0, 80, { fontFamily: 6, textAlign: "center", height: 50 }),
  text("right", 0, 150, { fontFamily: 8, textAlign: "right", opacity: 50 }),
  text("Oswald", 0, 190, { fontFamily: 60, lineHeight: 1.48, angle: 0.5 }),
  text("made far out", 0, 260, { fontFamily: 7, fontSize: 80, sizeScale: 4, width: 1200 }),
];

/** Every call that puts a letter down on the board, with the state it is put down in. */
function recorded(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const engine = window.__drawEngine!;
    const calls: string[] = [];
    const paint = CanvasRenderingContext2D.prototype;
    const [fill, stroke] = [paint.fillText, paint.strokeText];
    const round = (value: number) => Math.round(value * 1000) / 1000;
    const note = (how: string) =>
      function (this: CanvasRenderingContext2D, says: string, x: number, y: number) {
        const { a, b, c, d, e, f } = this.getTransform();
        calls.push(
          [
            how,
            JSON.stringify(says),
            round(x),
            round(y),
            `[${[a, b, c, d, e, f].map(round).join(" ")}]`,
            // Chromium writes a name of two words in quotes, WebKit and Firefox without.
            this.font.split(",")[0]!.replaceAll('"', ""),
            this.textAlign,
            this.textBaseline,
            round(this.globalAlpha),
          ].join(" "),
        );
      };
    paint.fillText = note("fill");
    paint.strokeText = note("stroke");
    engine.panBy(500 - engine.camera.x, 200 - engine.camera.y);
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
    paint.fillText = fill;
    paint.strokeText = stroke;
    return calls;
  });
}

test("texts with none of the three are painted by the calls they always were", async ({ page }) => {
  await openBoard(page, "as-it-was", { scene: BOARD });
  // The faces settled, so nothing is laid out again part way.
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const calls = await recorded(page);
  expect(calls).toEqual([
    'fill "no family" 0 0 [1 0 0 1 500 200] 20px system-ui left top 1',
    'fill "Excalifont" 0 17.62 [1 0 0 1 500 240] 20px Excalifont left alphabetic 1',
    'fill "two" 100 19.08 [1 0 0 1 500 280] 20px Nunito center alphabetic 1',
    'fill "lines" 100 44.08 [1 0 0 1 500 280] 20px Nunito center alphabetic 1',
    'fill "right" 200 17.5 [1 0 0 1 500 350] 20px Comic Shanns right alphabetic 0.5',
    'fill "Oswald" 0 23.84 [0.878 0.479 -0.479 0.878 518.235 343.588] 20px Oswald left alphabetic 1',
    'fill "made far out" 0 18.53 [4 0 0 4 500 460] 20px Lilita One left alphabetic 1',
  ]);
});
