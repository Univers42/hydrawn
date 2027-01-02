import type { OpticsBackend } from "../optics/backend.ts";
import { attach, detach } from "../optics/portal.ts";
import { preferences, setTone } from "./adapt.ts";
import { measure, Morph } from "./morph.ts";
import { Press } from "./press.ts";
import type { ContainerOptions, GlassOptions, Surface } from "./types.ts";

export class Registry {
  private elements = new Map<HTMLElement, GlassOptions>();
  private shapes = new Map<string, Morph>();
  private observer?: ResizeObserver;
  private abort?: AbortController;
  private layer: HTMLElement | undefined;
  private backend: OpticsBackend | undefined;
  private prefs: ReturnType<typeof preferences> | undefined;
  private press?: Press;
  private options: ContainerOptions = {};
  private frame: number | undefined;
  private last = 0;
  private queued = false;
  private initial = true;

  mount(backend: OpticsBackend, name: string, root?: HTMLElement) {
    this.backend = backend;
    this.layer = attach(name, root);
    backend.mount(this.layer);
    this.abort = new AbortController();
    const { signal } = this.abort;
    this.prefs = preferences(this.refresh, signal);
    this.press = new Press(this.shapes, this.wake, signal);
    this.observer = new ResizeObserver(this.refresh);
    this.elements.forEach((_, el) => this.observer?.observe(el));
    window.addEventListener("resize", this.refresh, { signal });
    window.addEventListener(
      "scroll",
      (event) => {
        if (this.carried(event.target)) this.measure(true);
      },
      { capture: true, passive: true, signal },
    );
    this.refresh();
    return () => this.dispose();
  }

  configure(options: ContainerOptions) {
    this.options = options;
    this.refresh();
  }

  // The container's own field element inside the shared optical layer.
  get fieldElement() {
    return this.layer;
  }

  // A dragged shape follows its layout box 1:1 until released; fling
  // hands the pointer velocity to the springs so release keeps momentum.
  drag(id: string, held: boolean) {
    const shape = this.shapes.get(id);
    if (shape) shape.dragging = held;
    this.wake();
  }

  fling(id: string, velocity: { x?: number; y?: number }) {
    this.shapes.get(id)?.fling(velocity);
    this.wake();
  }

  register(element: HTMLElement, options: GlassOptions) {
    this.elements.set(element, options);
    element.dataset.meniscusHost = options.id;
    this.observer?.observe(element);
    this.refresh();
    return () => {
      this.elements.delete(element);
      this.observer?.unobserve(element);
      delete element.dataset.meniscusHost;
      delete element.dataset.meniscusTone;
      element.style.removeProperty("--mg-clip");
      this.refresh();
    };
  }

  // A scroll moves a shape only when what scrolled holds it. A list scrolled
  // beside the glass is not a reason to measure every shape on each event.
  private carried(scroller: EventTarget | null) {
    if (!(scroller instanceof Element)) return true;
    for (const element of this.elements.keys()) if (scroller.contains(element)) return true;
    return false;
  }

  // Batch layout effects from one commit so replacement and removal of
  // the same identity never paint an intermediate empty frame.
  refresh = () => {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.measure(false);
    });
  };

  private get spacing() {
    return Math.max(0, this.options.spacing ?? 12);
  }

  private measure(scroll: boolean) {
    if (!this.prefs) return;
    const targets = measure(this.elements);
    const { ground } = this.prefs(this.options);
    for (const [id, shape] of this.shapes) shape.active = targets.has(id);
    for (const [id, target] of targets) {
      const shape = this.shapes.get(id);
      if (shape) shape.retarget(target, this.spacing, scroll);
      else this.shapes.set(id, new Morph(target, this.initial));
      for (const el of target.elements) {
        setTone(el, target.geometry, ground, this.options.backdropLuminance);
      }
    }
    this.initial = false;
    this.wake();
  }

  private wake = () => {
    if (!this.backend) return;
    if (this.frame === undefined) this.last = performance.now();
    this.render(this.last);
  };

  private tick = (time: number) => {
    this.frame = undefined;
    this.render(Math.max(this.last, time));
  };

  private render(time: number) {
    if (!this.prefs || !this.press || !this.layer) return;
    const { snap, ground } = this.prefs(this.options);
    const dt = snap ? Infinity : (time - this.last) / 1000;
    this.last = time;
    const surfaces: Surface[] = [];
    let moving = this.press.step(dt);
    for (const [id, shape] of this.shapes) {
      moving = shape.step(dt) || moving;
      const surface = shape.read(id);
      if (!shape.active && !surface.presence) {
        this.shapes.delete(id);
        continue;
      }
      if (shape.active) clipContent(shape, surface);
      surfaces.push(surface);
    }
    this.layer.dataset.moving = String(moving);
    this.backend?.render({
      surfaces,
      spacing: this.spacing,
      time,
      ground,
      moving,
      light: this.press.read(),
      tone: this.options.tone,
    });
    if (moving && this.frame === undefined) this.frame = requestAnimationFrame(this.tick);
    if (!moving && this.frame !== undefined) {
      cancelAnimationFrame(this.frame);
      this.frame = undefined;
    }
  }

  private dispose() {
    this.abort?.abort();
    this.observer?.disconnect();
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.backend?.dispose();
    if (this.layer) detach(this.layer);
    this.backend = this.prefs = this.layer = undefined;
    this.shapes.clear();
    this.initial = true;
  }
}

function clipContent({ target }: Morph, s: Surface) {
  const b = target.geometry;
  const x = s.x - b.x,
    y = s.y - b.y;
  const inset = [y, b.width - x - s.width, b.height - y - s.height, x].map((v) => v + "px");
  const only = target.elements.length === 1 ? target.elements[0] : undefined;
  only?.style.setProperty("--mg-clip", "inset(" + inset.join(" ") + " round " + s.radius + "px)");
}
