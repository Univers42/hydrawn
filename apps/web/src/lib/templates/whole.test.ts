import { describe, expect, it } from "vitest";
import { openWhole, wholeIfNew } from "./whole.ts";

/** An engine whose fit is eased: the camera is on its way until it is put there. */
function board() {
  const calls: string[] = [];
  let camera = { x: 0, y: 0, scale: 1 };
  let target = camera;
  return {
    calls,
    get camera() {
      return camera;
    },
    get cameraTarget() {
      return target;
    },
    zoomToFit: () => {
      calls.push("fit");
      target = { x: 40, y: 90, scale: 0.5 };
    },
    panBy: (dx: number, dy: number) => {
      camera = { ...camera, x: camera.x + dx, y: camera.y + dy };
    },
    zoomAt: (_x: number, _y: number, by: number) => {
      camera = { ...camera, scale: camera.scale * by };
    },
  };
}

describe("a drawing made from a template", () => {
  it("is seen whole at once, in the room the bars leave, the first time it opens", () => {
    const engine = board();
    const measure = () => void engine.calls.push("measure");
    openWhole("new");
    wholeIfNew("new", engine, measure);
    expect(engine.calls).toEqual(["measure", "fit"]);
    expect(engine.camera).toEqual({ x: 40, y: 90, scale: 0.5 });
    wholeIfNew("new", engine, measure);
    expect(engine.calls, "and is left alone after").toHaveLength(2);
  });

  it("is the only one: another drawing opens where it always did", () => {
    const engine = board();
    openWhole("new");
    wholeIfNew("mine", engine, () => expect.fail("measured"));
    expect(engine.camera).toEqual({ x: 0, y: 0, scale: 1 });
  });
});
