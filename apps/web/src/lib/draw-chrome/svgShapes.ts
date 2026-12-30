/**
 * An SVG picture's own shapes, read off its document.
 *
 * Decoding at the edge, and nothing else: the browser parses the SVG, works out its styles
 * and its transforms, and is asked for each drawable shape's path, the matrix that puts it
 * in the picture, and its colours, widths, opacity and dashes. What is made of the list —
 * curves flattened, sub-paths split, what lies over what, the way a pen goes through them,
 * what they are on the board — is the engine's (`engine/…/scene/svg_shapes.rs`), to which
 * the browser's own numbers go untouched.
 *
 * **The document is somebody else's, so it is opened where it can do nothing**: in a
 * sandboxed frame that runs no script, under a policy that loads nothing. An `<img>` gives
 * an SVG the same two promises and is why one can be shown at all; reading one must not
 * give either away.
 *
 * See `docs/reference/images.md` › "An SVG's own shapes".
 */
import type { SvgForm, SvgShape, SvgShapes } from "@osionos/draw-engine/vectorize";

/** What an SVG has that is not read as it is, and how many of each. */
export interface Unread {
  /** Colours that run from one to another: each comes to one flat colour. */
  gradients: number;
  /** Shapes filled with a picture of their own: left with no colour. */
  patterns: number;
  /** Things cut to a shape, to a picture inside the picture, or faded by one: taken whole. */
  clips: number;
  /** Blurs, shadows and the like: left out. */
  filters: number;
  /** Lines of writing. */
  texts: number;
  /** Pictures inside the picture, and pages. */
  pictures: number;
  /** Arrowheads and dots put on the ends of lines. */
  markers: number;
}

export interface SvgReading {
  shapes: SvgShapes;
  unread: Unread;
}

/** More drawable things than this and an SVG is a picture, not a drawing. */
const MOST_SHAPES = 5_000;
/** How deep a `<use>` may lead to another: a document can be written to go round for good. */
const DEEPEST_USE = 8;
/**
 * What reading one SVG may cost, in things gone past: an element copied into a `<use>`'s
 * place, a letter of a path, a group round a shape, a colour of a blend. A few lines of
 * SVG can ask for a billion copies of one shape; past this it is a picture, not a drawing.
 */
const MOST_WORK = 8_000_000;
/** An element is looked up, copied and laid out: this many times the trouble of a letter. */
const AN_ELEMENT = 100;
/** How deep in one another groups are followed: a page can only go so far into itself. */
const DEEPEST_GROUP = 500;
/** What an SVG that says nothing of its size is laid out at: the replaced-element default. */
const NO_SIZE = { width: 300, height: 150 };

const SVG_NS = "http://www.w3.org/2000/svg";
const PREFIX = "data:image/svg+xml;base64,";

/** Whether a picture's `data:` URL is an SVG. */
export function isSvg(dataUrl: string): boolean {
  return dataUrl.startsWith(PREFIX);
}

/** The text of an SVG `data:` URL; `null` for what is not one. */
export function svgText(dataUrl: string): string | null {
  if (!isSvg(dataUrl)) return null;
  try {
    const bytes = Uint8Array.from(atob(dataUrl.slice(PREFIX.length)), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** What is never drawn where it stands: it is there for something else to point at. */
const NOT_DRAWN = new Set([
  "defs",
  "symbol",
  "clipPath",
  "mask",
  "marker",
  "pattern",
  "linearGradient",
  "radialGradient",
  "filter",
  "title",
  "desc",
  "metadata",
  "style",
  "script",
]);
const GROUPS = new Set(["g", "svg", "a", "switch"]);

/** Thrown out of the reading of an SVG that would cost more than {@link MOST_WORK}. */
export class TooMuchToRead extends Error {}

/** Counts what a reading has cost, and stops it when that is too much. */
export class Cost {
  private spent = 0;

  constructor(private readonly most = MOST_WORK) {}

  add(steps: number): void {
    this.spent += steps;
    if (this.spent > this.most) throw new TooMuchToRead();
  }
}

/**
 * Whether a computed colour is written the way every one of them was before CSS had other
 * colour spaces: what the engine reads. `oklch()`, `color()` and the like stay as they were
 * written when a browser is asked for them.
 */
export function plainColour(value: string): boolean {
  return /^(#[0-9a-f]{3,8}|rgba?\([^)]*\))$/i.test(value);
}

/** The numbers in a computed list of lengths: `"4px, 2px"` is `[4, 2]`, `"none"` is none. */
export function lengths(list: string): number[] {
  return list
    .split(/[\s,]+/)
    .map(Number.parseFloat)
    .filter(Number.isFinite);
}

/** The id a computed `url("#id")` points at; `null` for a plain colour. */
export function pointsAt(value: string): string | null {
  const url = /^url\((["']?)[^#"')]*#([^"')]+)\1\)/.exec(value.trim());
  return url ? url[2]! : null;
}

type Animated = { baseVal: { value: number } };

/** What a picture inside the picture shows of what is in it, and whether that is all. */
interface Pane {
  left: number;
  top: number;
  right: number;
  bottom: number;
  cuts: boolean;
}

/** An SVG document open in a frame of its own. */
class Reader {
  readonly unread: Unread = {
    gradients: 0,
    patterns: 0,
    clips: 0,
    filters: 0,
    texts: 0,
    pictures: 0,
    markers: 0,
  };
  readonly shapes: SvgShape[] = [];
  private groups = 0;
  private readonly cost = new Cost();
  /** What each colour not written as `rgb()` comes to, and the stops of each blend. */
  private readonly seen = new Map<string, string>();
  private readonly blends = new Map<string, string[]>();
  /** What a hundredth comes to in each picture, for a length that is a share of it. */
  private readonly hundredths = new Map<Element, number>();
  /** The pictures inside the picture that are being read, outermost first. */
  private readonly panes: Pane[] = [];
  /** The one pixel a colour is painted on to be read: one, however many the colours. */
  private readonly pixel = Object.assign(document.createElement("canvas"), {
    width: 1,
    height: 1,
  }).getContext("2d", { willReadFrequently: true });

  constructor(
    private readonly root: SVGSVGElement,
    private readonly view: Window,
  ) {}

  /** The elements in a `<use>`'s place, so that each is one the browser can be asked about. */
  spread(node: Element, depth = 0, inside = 0): void {
    if (inside > DEEPEST_GROUP) throw new TooMuchToRead();
    for (const child of [...node.children]) {
      if (child.localName !== "use") {
        this.spread(child, depth, inside + 1);
        continue;
      }
      const link = child.getAttribute("href") ?? child.getAttributeNS(XLINK_NS, "href") ?? "";
      const target = link.startsWith("#")
        ? this.root.ownerDocument.getElementById(link.slice(1))
        : null;
      // One that points nowhere, or at something it is itself inside of, draws nothing.
      if (!target || target.contains(child) || depth >= DEEPEST_USE) {
        child.remove();
        continue;
      }
      const group = child.ownerDocument.createElementNS(SVG_NS, "g");
      for (const { name, value } of [...child.attributes]) {
        if (!["href", "xlink:href", "x", "y", "width", "height"].includes(name)) {
          group.setAttribute(name, value);
        }
      }
      // Asked before it is copied: a copy with copies in it is that many times as many.
      this.cost.add(AN_ELEMENT * (1 + target.getElementsByTagName("*").length));
      const at = (name: string) => child.getAttribute(name) ?? "0";
      // Placed by a nested viewport, because its `x` and `y` may be percentages and the
      // browser is the one who knows of what.
      const place = child.ownerDocument.createElementNS(SVG_NS, "svg");
      place.setAttribute("x", at("x"));
      place.setAttribute("y", at("y"));
      place.setAttribute("overflow", "visible");
      let copy = target.cloneNode(true) as Element;
      if (copy.localName === "symbol") {
        const symbol = child.ownerDocument.createElementNS(SVG_NS, "svg");
        for (const { name, value } of [...copy.attributes]) symbol.setAttribute(name, value);
        symbol.append(...copy.childNodes);
        copy = symbol;
      }
      if (copy.localName === "svg") {
        for (const side of ["width", "height"]) {
          const said = child.getAttribute(side);
          if (said) copy.setAttribute(side, said);
        }
      }
      copy.removeAttribute("id");
      place.append(copy);
      group.append(place);
      child.replaceWith(group);
      this.spread(place, depth + 1, inside + 1);
    }
  }

  /** Everything drawn in `node`, in order: `false` once there is too much of it. */
  read(node: Element, groups: readonly number[], opacity: number): boolean {
    for (const child of node.children) {
      const name = child.localName;
      if (NOT_DRAWN.has(name)) continue;
      this.cost.add(AN_ELEMENT + groups.length);
      const style = this.view.getComputedStyle(child);
      const strength = opacity * Number.parseFloat(style.opacity || "1");
      if (style.display === "none" || strength <= 0) continue;
      this.count(style);
      if (GROUPS.has(name)) {
        this.groups += 1;
        const pane = name === "svg" ? this.pane(child as SVGSVGElement, style) : null;
        if (pane) this.panes.push(pane);
        const more = this.read(child, [...groups, this.groups], strength);
        if (pane) this.panes.pop();
        if (pane?.cuts) this.unread.clips += 1;
        if (!more) return false;
        continue;
      }
      // What draws nothing has no place either: a drawing program's own notes, a movement
      // written between the shapes, a view.
      if (style.visibility !== "visible" || !("getScreenCTM" in child)) continue;
      const shape = this.shape(child as SVGGraphicsElement, style);
      if (shape) this.shapes.push({ ...shape, opacity: strength, groups: [...groups] });
      if (shape && !shape.unread) this.lookThrough(child);
      if (this.shapes.length > MOST_SHAPES) return false;
    }
    return true;
  }

  /** Says what of a thing's look is not read. */
  private count(style: CSSStyleDeclaration): void {
    const said = (value: string | undefined) =>
      value !== undefined && !["", "none"].includes(value);
    if (said(style.clipPath) && !this.cutsNothing(style.clipPath)) this.unread.clips += 1;
    if (said(style.maskImage) || pointsAt(style.mask ?? "")) this.unread.clips += 1;
    if (said(style.filter)) this.unread.filters += 1;
  }

  /** Where a picture inside the picture ends; `null` for one that cuts nothing off. */
  private pane(inner: SVGSVGElement, style: CSSStyleDeclaration): Pane | null {
    const m = (inner.parentNode as SVGGraphicsElement).getScreenCTM();
    if (style.overflow === "visible" || !m) return null;
    const [x, y, width, height] = [inner.x, inner.y, inner.width, inner.height].map(
      (side) => side.baseVal.value,
    ) as [number, number, number, number];
    const corners = [
      [x, y],
      [x + width, y],
      [x, y + height],
      [x + width, y + height],
    ].map(([cx, cy]) => new DOMPoint(cx, cy).matrixTransform(m));
    const across = corners.map((corner) => corner.x);
    const down = corners.map((corner) => corner.y);
    return {
      left: Math.min(...across),
      top: Math.min(...down),
      right: Math.max(...across),
      bottom: Math.max(...down),
      cuts: false,
    };
  }

  /** Marks the panes `node` sticks out of, by more than two hundredths of their size. */
  private lookThrough(node: Element): void {
    this.cost.add(this.panes.length);
    if (this.panes.every((pane) => pane.cuts)) return;
    const box = node.getBoundingClientRect();
    for (const pane of this.panes) {
      const [spareX, spareY] = [pane.right - pane.left, pane.bottom - pane.top].map(
        (side) => side * 0.02,
      ) as [number, number];
      pane.cuts ||=
        box.left < pane.left - spareX ||
        box.right > pane.right + spareX ||
        box.top < pane.top - spareY ||
        box.bottom > pane.bottom + spareY;
    }
  }

  /**
   * The lengths of a computed list, those that are shares of the picture as what they come
   * to: a browser leaves the `2%` of a line's width as it was written.
   */
  private long(node: SVGGraphicsElement, list: string): number[] {
    return list
      .split(/[\s,]+/)
      .map((each) => Number.parseFloat(each) * (each.endsWith("%") ? this.hundredth(node) : 1))
      .filter(Number.isFinite);
  }

  /** A hundredth of the picture `node` is in: a circle's radius is a share of the same. */
  private hundredth(node: SVGGraphicsElement): number {
    const inside = node.ownerSVGElement ?? this.root;
    let share = this.hundredths.get(inside);
    if (share === undefined) {
      const circle = inside.ownerDocument.createElementNS(SVG_NS, "circle");
      circle.setAttribute("r", "1%");
      inside.append(circle);
      share = circle.r.baseVal.value;
      circle.remove();
      this.hundredths.set(inside, share);
    }
    return share;
  }

  /**
   * Whether a clip is one plain rectangle round the whole picture, which is what a design
   * tool writes on every file and cuts nothing.
   */
  private cutsNothing(value: string): boolean {
    const clip = this.root.ownerDocument.getElementById(pointsAt(value) ?? "");
    const only = clip?.children.length === 1 ? clip.children[0]! : null;
    if (only?.localName !== "rect" || only.hasAttribute("transform")) return false;
    const { width, height } = only as SVGRectElement;
    const seen = this.root.viewBox.baseVal ?? this.root.getBoundingClientRect();
    return (
      (only as SVGRectElement).x.baseVal.value <= seen.x &&
      (only as SVGRectElement).y.baseVal.value <= seen.y &&
      width.baseVal.value >= seen.width &&
      height.baseVal.value >= seen.height
    );
  }

  private shape(node: SVGGraphicsElement, style: CSSStyleDeclaration): SvgShape | null {
    const m = node.getScreenCTM();
    if (!m) return null;
    const matrix = [m.a, m.b, m.c, m.d, m.e, m.f];
    const form = this.form(node);
    if (!form) return this.somewhere(node, matrix);
    for (const end of [style.markerStart, style.markerMid, style.markerEnd]) {
      if (pointsAt(end ?? "")) this.unread.markers += 1;
    }
    const pathLength = Number.parseFloat(node.getAttribute("pathLength") ?? "");
    return {
      ...form,
      ...(pathLength > 0 ? { pathLength } : {}),
      matrix,
      fill: this.paint(style.fill),
      fillOpacity: Number.parseFloat(style.fillOpacity || "1"),
      evenOdd: style.fillRule === "evenodd",
      stroke: this.paint(style.stroke),
      strokeOpacity: Number.parseFloat(style.strokeOpacity || "1"),
      strokeWidth: this.long(node, style.strokeWidth)[0] ?? 1,
      dashes: this.long(node, this.counted(style.strokeDasharray)),
      dashFrom: this.long(node, style.strokeDashoffset)[0] ?? 0,
      flatEnds: style.strokeLinecap === "butt",
    };
  }

  /** `text`, its length counted in what the reading costs. */
  private counted(text: string): string {
    this.cost.add(text.length);
    return text;
  }

  /** What a shape is, in its own numbers — lengths as the browser resolved them. */
  private form(node: SVGGraphicsElement): SvgForm | null {
    const value = (name: string) =>
      (node as unknown as Record<string, Animated>)[name]!.baseVal.value;
    switch (node.localName) {
      case "path":
        return { form: "path", d: this.counted(node.getAttribute("d") ?? "") };
      case "rect": {
        // One corner said is both.
        const [rx, ry] = ["rx", "ry"].map((side) => node.hasAttribute(side));
        const corner = (own: boolean | undefined, side: string, other: string) =>
          own ? value(side) : rx || ry ? value(other) : 0;
        return {
          form: "rect",
          at: [
            ...["x", "y", "width", "height"].map(value),
            corner(rx, "rx", "ry"),
            corner(ry, "ry", "rx"),
          ],
        };
      }
      case "circle":
        return { form: "ellipse", at: ["cx", "cy", "r", "r"].map(value) };
      case "ellipse":
        return { form: "ellipse", at: ["cx", "cy", "rx", "ry"].map(value) };
      case "line":
        return { form: "corners", at: ["x1", "y1", "x2", "y2"].map(value), closed: false };
      case "polyline":
      case "polygon":
        this.counted(node.getAttribute("points") ?? "");
        return {
          form: "corners",
          at: [...(node as SVGPolygonElement).points].flatMap(({ x, y }) => [x, y]),
          closed: node.localName === "polygon",
        };
      default:
        return null;
    }
  }

  /** The box of what is no path — writing, a picture — so that it is drawn in too. */
  private somewhere(node: SVGGraphicsElement, matrix: number[]): SvgShape | null {
    if (node.localName === "text") this.unread.texts += 1;
    else this.unread.pictures += 1;
    const box = node.getBBox();
    if (box.width <= 0 || box.height <= 0) return null;
    return { form: "rect", at: [box.x, box.y, box.width, box.height, 0, 0], matrix, unread: true };
  }

  /** A colour as it is, a gradient as its stops', and nothing for none or a pattern. */
  private paint(value: string): string[] {
    const id = pointsAt(value);
    if (id === null) return value === "none" || value === "" ? [] : [this.asRgb(value)];
    const source = this.root.ownerDocument.getElementById(id);
    if (source?.localName === "pattern") {
      this.unread.patterns += 1;
      return [];
    }
    this.unread.gradients += 1;
    let colours = this.blends.get(id);
    if (!colours) this.blends.set(id, (colours = this.stops(source)));
    this.cost.add(colours.length);
    return colours;
  }

  /** The colours of the gradient `source`. */
  private stops(source: Element | null): string[] {
    // A gradient may take its stops from another.
    for (let step = 0; source && step < DEEPEST_USE; step += 1) {
      const stops = [...source.children].filter((child) => child.localName === "stop");
      this.cost.add(AN_ELEMENT * stops.length);
      if (stops.length > 0) return stops.map((stop) => this.stop(stop));
      const link: string =
        source.getAttribute("href") ?? source.getAttributeNS(XLINK_NS, "href") ?? "";
      source = this.root.ownerDocument.getElementById(link.slice(1));
    }
    return [];
  }

  /**
   * A colour as `rgb()`, whichever way it is written: one in another colour space is
   * painted on a pixel, and the pixel read. As it was when that cannot be done, which the
   * engine then refuses.
   */
  private asRgb(value: string): string {
    if (plainColour(value)) return value;
    const known = this.seen.get(value);
    if (known !== undefined) return known;
    const pen = this.pixel;
    let plain = value;
    if (pen && CSS.supports("color", value)) {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = value;
      pen.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
      plain = `rgba(${r}, ${g}, ${b}, ${a! / 255})`;
    }
    this.seen.set(value, plain);
    return plain;
  }

  private stop(stop: Element): string {
    const { stopColor: said, stopOpacity } = this.view.getComputedStyle(stop);
    const stopColor = this.asRgb(said);
    const [r, g, b, a = 1] = lengths(stopColor.replace(/^rgba?\(/, ""));
    // Written with its strength in it, which is how a colour is handed over.
    return b === undefined
      ? stopColor
      : `rgba(${r}, ${g}, ${b}, ${a * Number.parseFloat(stopOpacity || "1")})`;
  }
}

const XLINK_NS = "http://www.w3.org/1999/xlink";

/** The policy the document is opened under: its own styles, and nothing from anywhere. */
const POLICY = "default-src 'none'; style-src 'unsafe-inline'";

/** An empty page that can run nothing and load nothing, out of sight. */
async function emptyFrame(size: { width: number; height: number }): Promise<HTMLIFrameElement> {
  const frame = document.createElement("iframe");
  // Its document can be read from here, and nothing in it can run.
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Laid out, because a shape with no layout has no matrix — and far off the page.
  frame.style.cssText = `position:fixed;left:-99999px;top:0;border:0;width:${size.width}px;height:${size.height}px;pointer-events:none`;
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${POLICY}"><body style="margin:0">`;
  await new Promise<void>((resolve) => {
    frame.addEventListener("load", () => resolve(), { once: true });
    document.body.append(frame);
  });
  return frame;
}

/**
 * The size an SVG is laid out at, so that a length that depends on it is the one that is
 * seen: what it says, as the browser makes it out — or, for one that says no width or no
 * height, its `viewBox`, whose shape it then has. A browser rounds that to whole pixels
 * when it is asked for it, and the drawing would sit a fraction of one off in the middle.
 */
async function shownSize(
  root: Element,
  dataUrl: string,
): Promise<{ width: number; height: number }> {
  const [, , width = 0, height = 0] = lengths((root.getAttribute("viewBox") ?? "").trim());
  const sized = root.hasAttribute("width") && root.hasAttribute("height");
  if (!sized && width > 0 && height > 0) return { width, height };
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const { naturalWidth, naturalHeight } = image;
  return naturalWidth > 0 && naturalHeight > 0
    ? { width: naturalWidth, height: naturalHeight }
    : NO_SIZE;
}

/**
 * The own shapes of an SVG `data:` URL, and what of it was not understood. `null` for what
 * is not an SVG, cannot be read, or holds more shapes than a drawing has — or would cost
 * more to read than any drawing does.
 */
export async function readSvgShapes(dataUrl: string): Promise<SvgReading | null> {
  const text = svgText(dataUrl);
  if (text === null) return null;
  const parsed = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
  if (parsed.localName !== "svg" || parsed.getElementsByTagName("parsererror").length > 0) {
    return null;
  }
  // Nothing of these is a shape, and none of them could do anything where it is going:
  // taken out all the same, so that it does not rest on that alone.
  for (const node of parsed.querySelectorAll("script, foreignObject > *")) node.remove();
  const size = await shownSize(parsed, dataUrl);
  const frame = await emptyFrame(size);
  try {
    const page = frame.contentDocument;
    const view = frame.contentWindow;
    if (!page || !view) return null;
    const root = page.importNode(parsed, true) as Element as SVGSVGElement;
    root.setAttribute("width", String(size.width));
    root.setAttribute("height", String(size.height));
    root.style.cssText += `;position:absolute;left:0;top:0;margin:0;width:${size.width}px;height:${size.height}px;transform:none`;
    page.body.append(root);
    const reader = new Reader(root, view);
    reader.spread(root);
    if (!reader.read(root, [], Number.parseFloat(view.getComputedStyle(root).opacity || "1"))) {
      return null;
    }
    const box = root.getBoundingClientRect();
    return {
      shapes: { frame: [box.x, box.y, box.width, box.height], shapes: reader.shapes },
      unread: reader.unread,
    };
  } catch (error) {
    // Too much of it, and it is a picture.
    if (error instanceof TooMuchToRead) return null;
    throw error;
  } finally {
    frame.remove();
  }
}
