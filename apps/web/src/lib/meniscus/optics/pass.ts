import { bounds, type Box } from "../core/shapes.ts";
import type { Frame } from "../core/types.ts";
import type { OpticsBackend } from "./backend.ts";
import type { lens } from "./live/filter.ts";
import { origin, region } from "./portal.ts";
import { encode, raster } from "./raster.ts";

// Caveat: moving frames stretch the previous texture for up to this long.
// At rest refit immediately, even when the last refresh was only a frame ago.
export const refitMs = 80;

function extent(frame: Frame, b: Box) {
  // Caveat: allow for a neck expanding outside the union's bounding box
  // and a little over two standard deviations of shadow falloff.
  const pad = 22 + (frame.surfaces.length > 1 ? frame.spacing * 0.5 : 0);
  return { x: b.x - pad, y: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2 };
}

// Caveat: cache only the last local geometry. Pure translation, including
// scrolling fixed glass over the page, must never invalidate its map.
function signature(frame: Frame, b: Box, coarse = false) {
  // Caveat: when motion has shrunk below a few pixels, keep stretching.
  // A full precision key still forces a final fit at the exact resting size.
  const key = (v: number) => (coarse ? Math.round(v / 3) : v);
  return JSON.stringify([
    frame.ground,
    frame.tone,
    frame.spacing,
    ...frame.surfaces.map((s) => [
      key(Math.round((s.x - b.x) * 100) / 100),
      key(Math.round((s.y - b.y) * 100) / 100),
      key(s.width),
      key(s.height),
      key(s.radius),
      key(48 * s.curve),
      key(64 * s.presence),
      key(64 * (s.lens ?? 0)),
      s.tint,
      s.variant,
      s.density,
      s.frost,
    ]),
  ]);
}

// What a mounted pass draws into. The canvas is made here and asked for nothing
// else, so it has a 2D context; `paint` is null only where a browser has none.
interface Stage {
  host: HTMLElement;
  pane: HTMLElement;
  paint: CanvasRenderingContext2D | null;
}

export class FieldPass implements OpticsBackend {
  private createLens: typeof lens | undefined;
  private stage: Stage | undefined;
  private lens: ReturnType<typeof lens> | undefined;
  private previous = "";
  private coarse = "";
  private last = -Infinity;
  private count = 0;
  private scatter = 0;
  private padding = { x: 0, y: 0 };

  constructor(createLens?: typeof lens) {
    this.createLens = createLens;
  }

  mount(host: HTMLElement) {
    this.lens = this.createLens?.(host);
    host.dataset.backend = this.lens ? "live" : "frost";
    host.dataset.rebuilds = "0";
    const pane = document.createElement("div");
    const canvas = document.createElement("canvas");
    const paint = canvas.getContext("2d", { willReadFrequently: true });
    const fill = "position:absolute;inset:0;width:100%;height:100%;";
    canvas.style.cssText = fill;
    pane.style.cssText =
      fill +
      "mask-size:100% 100%;mask-repeat:no-repeat;" +
      "-webkit-backdrop-filter:var(--mg-backdrop);backdrop-filter:var(--mg-backdrop)";
    host.append(pane, canvas);
    this.stage = { host, pane, paint };
  }

  // A pass is rendered and disposed of only once it is mounted: the registry
  // mounts it before anything else. Before that there is nothing to draw into.
  private mounted(): Stage {
    if (!this.stage) throw new TypeError("meniscus: a field pass is used before it is mounted");
    return this.stage;
  }

  render(frame: Frame) {
    const stage = this.mounted();
    const { host } = stage;
    host.hidden = !frame.surfaces.length;
    if (host.hidden) {
      this.previous = "";
      return region(host);
    }
    const target = bounds(frame.surfaces);
    const b = extent(frame, target);
    host.dataset.width = String(target.width);
    host.dataset.height = String(target.height);
    host.dataset.ground = frame.ground;
    host.dataset.shapes = String(frame.surfaces.length);
    const key = signature(frame, b);
    const coarse = signature(frame, b, true);
    const due = frame.time - this.last >= refitMs && coarse !== this.coarse;
    if (key !== this.previous && (!this.previous || !frame.moving || due)) {
      this.coarse = coarse;
      this.padding = { x: (target.x - b.x) / target.width, y: (target.y - b.y) / target.height };
      this.fit(stage, frame, b);
      this.previous = key;
      this.last = frame.time;
    }
    this.illuminate(stage, frame, this.position(host, target));
    region(host, target);
  }

  private position(host: HTMLElement, target: Box) {
    // Stretch the shadow padding with the texture, keeping the visible
    // rim on the spring even during a large change of aspect ratio.
    const dx = this.padding.x * target.width,
      dy = this.padding.y * target.height;
    const x = target.x - dx,
      y = target.y - dy;
    const width = target.width + 2 * dx,
      height = target.height + 2 * dy;
    const from = origin(host);
    Object.assign(host.style, {
      left: x - from.x + "px",
      top: y - from.y + "px",
      width: width + "px",
      height: height + "px",
    });
    return { x, y, width, height };
  }

  private illuminate({ host, pane }: Stage, { ground, surfaces, light }: Frame, box: Box) {
    const amount = Math.max(...surfaces.map((s) => s.presence));
    // Caveat: the largest bezel is 19px. SVG scale covers signed offsets
    // from -0.5 to +0.5, with a little extra pull for magnification.
    this.lens?.scale(48 * amount);
    const filter = "saturate(1.45) blur(" + this.scatter * amount + "px) " + (this.lens?.url ?? "");
    host.style.setProperty("--mg-filter", ground === "glass" ? filter : "none");
    if (!light || ground !== "glass") {
      pane.style.background = "none";
      return;
    }
    const origin = light.x - box.x + "px " + (light.y - box.y) + "px";
    pane.style.background =
      "radial-gradient(circle " +
      light.radius +
      "px at " +
      origin +
      ", rgb(255 255 255 / " +
      light.strength * 0.6 +
      "), transparent)";
  }

  private fit({ host, pane, paint }: Stage, frame: Frame, box: Box) {
    if (!paint) throw new TypeError("meniscus: a canvas gave no 2D context");
    const mark = "meniscus:map:" + host.dataset.meniscusField;
    performance.mark(mark);
    const { mask, overlay, map, scatter } = raster(frame, box, !!this.lens, paint);
    this.scatter = scatter;
    if (map) {
      this.lens?.fit(encode(map));
      host.dataset.rebuilds = String(++this.count);
    }
    pane.style.maskImage = 'url("' + encode(mask) + '")';
    paint.canvas.width = overlay.width;
    paint.canvas.height = overlay.height;
    paint.putImageData(overlay, 0, 0);
    if (map) {
      // Caveat: bound timeline storage to the latest fit. PerformanceObserver
      // still receives every measurement, including encodes and DOM updates.
      performance.clearMeasures(mark);
      const entry = performance.measure(mark, mark);
      host.dataset.rebuildMs = entry.duration.toFixed(2);
    }
    performance.clearMarks(mark);
  }

  dispose() {
    const { host } = this.mounted();
    host.replaceChildren();
    region(host);
  }
}
