<script lang="ts">
  import { onDestroy } from "svelte";
  import { worldToScreen } from "@osionos/draw-engine/cameraMath";
  import type { Camera } from "@osionos/draw-engine/types";
  import { CURSOR_SHAPES, DEFAULT_SHAPE } from "../realtime/collabProfile.ts";
  import {
    glideTime,
    snapGlide,
    startGlide,
    stepGlide,
    type Glide,
  } from "../realtime/cursorGlide.ts";
  import { SMALL_ROOM, cursorInterval } from "../realtime/roomPacing.ts";
  import type { PeerCursor } from "../realtime/realtimeClient.ts";

  let {
    peers = [],
    camera,
  }: {
    peers: PeerCursor[];
    camera?: Camera;
  } = $props();

  /** How far outside the layer a cursor is still drawn, so one gliding in is seen arriving. */
  const MARGIN = 200;

  /**
   * Where each cursor is drawn, in the board's coordinates, on its way to where its peer
   * last said it was (`cursorGlide.ts`). Not reactive: it changes every frame, and `tick`
   * says when.
   *
   * In the board's coordinates on purpose. The glide used to be a CSS transition on the
   * screen position, so panning or zooming sent every cursor sliding after the board
   * instead of staying on it; here the camera is applied to wherever the glide is, each
   * time, and a pan moves a cursor exactly as it moves the drawing under it.
   */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- stepped sixty times a second; `tick` is the one signal
  const glides = new Map<string, Glide>();
  let tick = $state(0);
  let raf = 0;
  let lastFrame = 0;

  /** Someone who asked for less motion gets cursors that are simply where they are. */
  function still(): boolean {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  /**
   * Whether this cursor travels. A laser's does not: its trail is drawn by the engine at
   * every position as it arrives (`peerLaser.ts`), and a cursor trailing its own trail
   * would read as two pointers.
   */
  function glided(peer: PeerCursor): boolean {
    return peer.tool !== "laser";
  }

  $effect(() => {
    const snap = still();
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- a local, gone when the effect returns
    const here = new Set<string>();
    for (const peer of peers) {
      if (!peer.pointed) continue;
      here.add(peer.clientId);
      const glide = glides.get(peer.clientId);
      if (!glide) {
        glides.set(peer.clientId, startGlide(peer.x, peer.y));
      } else if (snap || !glided(peer)) {
        snapGlide(glide, peer.x, peer.y);
      } else {
        glide.tx = peer.x;
        glide.ty = peer.y;
      }
    }
    for (const id of glides.keys()) if (!here.has(id)) glides.delete(id);
    wake();
  });

  function wake(): void {
    if (raf || typeof requestAnimationFrame !== "function") return;
    lastFrame = 0;
    raf = requestAnimationFrame(frame);
  }

  /** One step for every cursor still travelling; the loop ends when none is. */
  function frame(now: number): void {
    raf = 0;
    const dt = lastFrame ? now - lastFrame : 1000 / 60;
    lastFrame = now;
    const smooth = glideTime(cursorInterval(peers.length));
    // A twentieth of a screen pixel: nearer than that, it has arrived.
    const rest = 0.05 / (camera?.scale || 1);
    let travelling = false;
    for (const glide of glides.values()) {
      if (stepGlide(glide, dt, smooth, rest)) travelling = true;
    }
    tick += 1;
    if (travelling) raf = requestAnimationFrame(frame);
  }

  // A loop that outlived the board is what `packages/board`'s mount spec catches.
  onDestroy(() => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  });

  /**
   * Where each pointing peer is on screen, and only those on or near it: a hundred people
   * spread over a large board are mostly somewhere else, and an element that is clipped
   * anyway still costs a slow machine its layout and its layer.
   *
   * "On screen" is the window, read as each list arrives: the layer is never larger than
   * it, so nothing visible is left out, and it needs neither a layout read nor an observer
   * to keep — one that outlived the board is what `packages/board`'s mount spec catches.
   */
  const shown = $derived.by(() => {
    void tick;
    const list: { peer: PeerCursor; sx: number; sy: number }[] = [];
    const width = typeof window === "undefined" ? Infinity : window.innerWidth;
    const height = typeof window === "undefined" ? Infinity : window.innerHeight;
    for (const peer of peers) {
      if (!peer.pointed) continue;
      // Before its first step, and for one that does not travel: where it was said to be.
      const glide = glided(peer) ? glides.get(peer.clientId) : undefined;
      const { sx, sy } = toScreen(glide?.x ?? peer.x, glide?.y ?? peer.y);
      if (sx < -MARGIN || sy < -MARGIN || sx > width + MARGIN || sy > height + MARGIN) continue;
      list.push({ peer, sx, sy });
    }
    return list;
  });

  /** Past this many, shadows are dropped: on a machine with no GPU each is painted in software. */
  const crowded = $derived(peers.length > SMALL_ROOM);

  function toScreen(x: number, y: number): { sx: number; sy: number } {
    if (!camera) return { sx: x, sy: y };
    const { x: sx, y: sy } = worldToScreen(camera, x, y);
    return { sx, sy };
  }
</script>

<div class="peer-cursors-layer" class:crowded aria-hidden="true">
  {#each shown as { peer, sx, sy } (peer.clientId)}
    {@const art = CURSOR_SHAPES[peer.shape ?? DEFAULT_SHAPE]}
    <div class="cursor-wrapper" style:transform="translate({sx}px, {sy}px)">
      <svg
        class="cursor-icon"
        class:centered={art.centered}
        viewBox="0 0 16 16"
        width="20"
        height="20"
        fill={peer.color}
      >
        <path d={art.path} stroke="#ffffff" stroke-width="1.5" />
      </svg>
      <span class="cursor-tag" style:background={peer.color}>
        {peer.name}
      </span>
    </div>
  {/each}
</div>

<style>
  .peer-cursors-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
    z-index: 10;
  }

  .cursor-wrapper {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    align-items: flex-start;
    /* No transition: the glide is stepped in the board's coordinates (`cursorGlide.ts`). */
    will-change: transform;
  }

  .cursor-icon {
    flex: none;
    overflow: visible;
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.28));
  }

  /* A shape that sits around its point rather than pointing at it. */
  .cursor-icon.centered {
    margin: -10px 0 0 -10px;
  }

  .crowded .cursor-icon {
    filter: none;
  }

  .crowded .cursor-tag {
    box-shadow: none;
  }

  .cursor-tag {
    margin-left: 4px;
    margin-top: 12px;
    padding: 2px 8px;
    border-radius: 999px;
    color: #ffffff;
    font-size: 11px;
    font-weight: 600;
    line-height: 16px;
    letter-spacing: 0.01em;
    white-space: nowrap;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
  }
</style>
