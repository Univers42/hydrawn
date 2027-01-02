import { gap, type Box } from "../core/shapes.ts";

// One optical layer a root. Without a root the layer covers the viewport, on the
// body; with one it covers that root, and the root is what places it in the stack.
const layers = new Map<HTMLElement, HTMLElement>();
const regions = new Map<HTMLElement, Box>();

export function attach(name: string, root?: HTMLElement) {
  const home = root ?? document.body;
  let layer = layers.get(home);
  if (!layer) {
    layer = document.createElement("div");
    layer.dataset.meniscusLayer = "";
    layer.ariaHidden = "true";
    layer.style.cssText =
      // A field's shadow reaches past its shapes: cut at the root's edge, or a bar near
      // that edge makes the root wider than it is, and something to scroll.
      (root ? "position:absolute;overflow:clip;" : "position:fixed;") +
      "inset:0;pointer-events:none;z-index:var(--meniscus-layer,10)";
    home.append(layer);
    layers.set(home, layer);
  }
  const field = document.createElement("div");
  field.dataset.meniscusField = name;
  field.style.position = "absolute";
  layer.append(field);
  return field;
}

// Where the layer's own corner is on the viewport: shapes are measured there,
// and a field is placed inside its layer.
export function origin(host: HTMLElement) {
  const layer = host.parentElement;
  if (!layer || layer.style.position === "fixed") return { x: 0, y: 0 };
  const { x, y } = layer.getBoundingClientRect();
  return { x, y };
}

// Caveat: independent fields that overlap cannot read the same pristine
// backdrop. Only the backmost pass samples there. Use one container to fuse.
export function region(host: HTMLElement, box?: Box) {
  if (box) regions.set(host, box);
  else regions.delete(host);
  const painted: Box[] = [];
  for (const child of host.parentElement?.children ?? []) {
    if (!(child instanceof HTMLElement)) continue;
    const area = regions.get(child);
    if (!area) continue;
    const collision = painted.some((other) => gap(other, area) === 0);
    child.style.setProperty("--mg-backdrop", collision ? "none" : "var(--mg-filter)");
    painted.push(area);
  }
}

export function detach(host: HTMLElement) {
  const layer = host.parentElement;
  regions.delete(host);
  host.remove();
  if (!layer) return;
  const first = layer.firstElementChild;
  if (first instanceof HTMLElement) region(first, regions.get(first));
  if (!layer.childElementCount) {
    layer.remove();
    for (const [home, each] of layers) if (each === layer) layers.delete(home);
  }
}
