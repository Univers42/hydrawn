<script lang="ts">
  import { worldToScreen } from "@osionos/draw-engine/cameraMath";
  import type { Camera } from "@osionos/draw-engine/types";
  import { CURSOR_SHAPES, DEFAULT_SHAPE } from "../realtime/collabProfile.ts";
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
   * Where each pointing peer is on screen, and only those on or near it: a hundred people
   * spread over a large board are mostly somewhere else, and an element that is clipped
   * anyway still costs a slow machine its layout and its layer.
   *
   * "On screen" is the window, read as each list arrives: the layer is never larger than
   * it, so nothing visible is left out, and it needs neither a layout read nor an observer
   * to keep — one that outlived the board is what `packages/board`'s mount spec catches.
   */
  const shown = $derived.by(() => {
    const list: { peer: PeerCursor; sx: number; sy: number }[] = [];
    const width = typeof window === "undefined" ? Infinity : window.innerWidth;
    const height = typeof window === "undefined" ? Infinity : window.innerHeight;
    for (const peer of peers) {
      if (!peer.pointed) continue;
      const { sx, sy } = toScreen(peer.x, peer.y);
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

  /**
   * How long a cursor takes to glide to where it was last said to be: the time until the
   * next word of it. In a crowded room that is up to 800 ms (`cursorInterval`), and a
   * cursor that jumped that far several times a second would read as broken; gliding over
   * the same interval it reads as moving.
   */
  const glide = $derived(Math.max(80, cursorInterval(peers.length)));
</script>

<div class="peer-cursors-layer" class:crowded aria-hidden="true" style:--glide="{glide}ms">
  {#each shown as { peer, sx, sy } (peer.clientId)}
    {@const art = CURSOR_SHAPES[peer.shape ?? DEFAULT_SHAPE]}
    <div
      class="cursor-wrapper"
      class:paced={glide > 80}
      style:transform="translate({sx}px, {sy}px)"
    >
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
    transition: transform var(--glide, 0.08s) ease-out;
    will-change: transform;
  }

  /* Between two far-apart positions an even speed reads as one movement. */
  .cursor-wrapper.paced {
    transition-timing-function: linear;
  }

  .cursor-icon {
    flex: none;
    overflow: visible;
    filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.2));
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

  /* Someone who asked for less motion gets cursors that are simply where they are. */
  @media (prefers-reduced-motion: reduce) {
    .cursor-wrapper {
      transition: none;
    }
  }

  .cursor-tag {
    margin-left: 6px;
    margin-top: 10px;
    padding: 2px 8px;
    border-radius: 6px;
    color: #ffffff;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
  }
</style>
