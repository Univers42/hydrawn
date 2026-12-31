import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";

/**
 * A frame is a window onto a region: what sticks out of it is cut off, with the frame in
 * sight and out of it (`engine/frame.rs` › `clips_of`; `staticScene.ts@1118751f:330-391`).
 */
test("what sticks out of a frame stays cut off when the frame is scrolled out of sight", async ({
  page,
}) => {
  const sign = {
    ...rectangleElement("sign", 300, 300),
    width: 3000,
    height: 100,
    roughness: 0,
    backgroundColor: "#c2410c",
    fillStyle: "solid",
    frameId: "scene",
  } as unknown as SceneElement;
  const frame = {
    ...rectangleElement("scene", 100, 200),
    type: "frame",
    name: "One",
    width: 400,
    height: 300,
  } as unknown as SceneElement;
  await openBoard(page, "window", { scene: [sign, frame] });

  // Scrolled so many screen pixels further, and what a point of the board then is.
  const at = (scrolled: number, x: number, y: number): Promise<number[]> =>
    page.evaluate(
      async ([scrolled, x, y]) => {
        const engine = window.__drawEngine as unknown as {
          panBy(dx: number, dy: number): void;
        };
        engine.panBy(-scrolled!, 0);
        await new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
        const canvas = document.querySelector("canvas")!;
        const ratio = canvas.width / canvas.clientWidth;
        const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d")!;
        copy.drawImage(canvas, 0, 0);
        return [...copy.getImageData(x! * ratio, y! * ratio, 1, 1).data.slice(0, 3)];
      },
      [scrolled, x, y],
    );
  const RED = [0xc2, 0x41, 0x0c];
  expect(await at(0, 400, 350), "inside the frame").toEqual(RED);
  expect(await at(0, 700, 350), "past its edge, the frame in sight").not.toEqual(RED);
  expect(await at(1000, 700, 350), "and with the frame out of sight").not.toEqual(RED);
});
