import { describe, expect, it } from "vitest";
import { TEMPLATES } from "./index.ts";
import { openWhole, wholeIfNew } from "./whole.ts";

const template = TEMPLATES[0]!;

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
    openWhole("new", template);
    expect(wholeIfNew("new", engine, measure), "and which it was made from").toBe(template);
    expect(engine.calls).toEqual(["measure", "fit"]);
    expect(engine.camera).toEqual({ x: 40, y: 90, scale: 0.5 });
    expect(wholeIfNew("new", engine, measure)).toBeNull();
    expect(engine.calls, "and is left alone after").toHaveLength(2);
  });

  it("is the only one: another drawing opens where it always did", () => {
    const engine = board();
    openWhole("new", template);
    expect(wholeIfNew("mine", engine, () => expect.fail("measured"))).toBeNull();
    expect(engine.camera).toEqual({ x: 0, y: 0, scale: 1 });
  });
});
