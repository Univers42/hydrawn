<script lang="ts">
  /**
   * The board while a colour is being picked off it (`eyeDropper.ts`): a sheet over the
   * canvas that takes the pointer, and a swatch that rides beside it.
   *
   * It is under the chrome and not over it: a press on a tool or on the panel is a press
   * there, and ends the picking (`onCancel`). A mouse shows the colour as it moves; a finger
   * or a pen shows it while it is down and takes it on lifting.
   *
   * No colour is worked out here. The engine is asked once a frame, at most.
   */
  import { onMount } from "svelte";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { Sampled } from "@osionos/draw-engine/types";
  import { EYE_DROP_WORDS as words, type ColorKind } from "./colors.ts";
  import { eyeDropTarget, swatchPlace } from "./eyeDropper.ts";
  import { eventOrigin } from "./shadowRoot.ts";

  let {
    engine,
    canvas,
    kind,
    from,
    shown = (color) => color,
    onPick,
    onCancel,
  }: {
    engine: DrawEngine;
    /** The element the canvas fills: what a point on the screen is measured from. */
    canvas: HTMLElement;
    kind: ColorKind;
    /** Where the pointer was last, so the swatch is there before it moves. */
    from: { x: number; y: number } | null;
    /** What the canvas draws a stored colour in (`ink.ts`). */
    shown?: (color: string) => string;
    onPick: (color: string, target: ColorKind) => void;
    onCancel: () => void;
  } = $props();

  let sheet: HTMLDivElement | undefined = $state();
  let swatch: HTMLDivElement | undefined = $state();
  let at = $state<{ x: number; y: number; touch: boolean } | null>(null);
  let alt = $state(false);
  let sampled = $state.raw<Sampled | null>(null);
  let place = $state({ left: 0, top: 0 });

  const target = $derived(eyeDropTarget(kind, alt));

  let raf = 0;
  /** Reads the colour where the pointer has got to, once for however many moves there were. */
  function look(): void {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (at) sampled = engine.sampleColour(at.x, at.y);
    });
  }

  $effect(() => {
    if (!at || !swatch || !sheet) return;
    // As wide as what it says, which is longer on bare paper.
    void sampled?.paper;
    place = swatchPlace(
      at,
      at.touch,
      { width: swatch.offsetWidth, height: swatch.offsetHeight },
      { width: sheet.clientWidth, height: sheet.clientHeight },
    );
  });

  onMount(() => {
    if (from) {
      at = { ...from, touch: false };
      look();
    }
    return () => cancelAnimationFrame(raf);
  });

  function pointOf(event: PointerEvent): { x: number; y: number; touch: boolean } {
    const box = canvas.getBoundingClientRect();
    return {
      x: event.clientX - box.left,
      y: event.clientY - box.top,
      touch: event.pointerType !== "mouse",
    };
  }

  /** The press this pick is: a second finger is not one, and a pick is one press. */
  let pressed: number | null = null;

  function onDown(event: PointerEvent): void {
    // Not the browser's: it would move the focus off the board, and the keys with it.
    event.preventDefault();
    if (event.button !== 0) return onCancel();
    if (pressed !== null) return;
    pressed = event.pointerId;
    try {
      // So that a finger which slides onto the panel still lifts here.
      sheet?.setPointerCapture(event.pointerId);
    } catch {
      // Gone already: it lifted before this was read. Its `pointerup` says so.
    }
    alt = event.altKey;
    at = pointOf(event);
    look();
  }

  function onMove(event: PointerEvent): void {
    if (pressed !== null && event.pointerId !== pressed) return;
    if (pressed === null && event.pointerType === "touch") return;
    alt = event.altKey;
    at = pointOf(event);
    look();
  }

  function onUp(event: PointerEvent): void {
    if (event.pointerId !== pressed) return;
    pressed = null;
    const point = pointOf(event);
    // Asked here and not read off the swatch, which may be a frame behind the finger.
    const picked = engine.sampleColour(point.x, point.y);
    if (picked) onPick(picked.colour, eyeDropTarget(kind, event.altKey));
    else onCancel();
  }

  /** Alt says the other colour at once, and is kept from the browser's own menu bar. */
  function onAlt(event: KeyboardEvent): void {
    if (event.key !== "Alt") return;
    event.preventDefault();
    alt = event.type === "keydown";
  }

  /** A press anywhere else — a tool, a row, the page — is an answer too. */
  function onPressElsewhere(event: PointerEvent): void {
    if (!sheet?.contains(eventOrigin(event) as Node | null)) onCancel();
  }
</script>

<svelte:window
  onkeydown={onAlt}
  onkeyup={onAlt}
  onblur={onCancel}
  onpointerdowncapture={onPressElsewhere}
/>

<div
  bind:this={sheet}
  class="eye-drop"
  role="presentation"
  onpointerdown={onDown}
  onpointermove={onMove}
  onpointerup={onUp}
  onpointercancel={onCancel}
  oncontextmenu={(event) => {
    event.preventDefault();
    onCancel();
  }}
>
  {#if at && sampled}
    <div
      bind:this={swatch}
      class="swatch"
      data-target={target}
      data-color={sampled.colour}
      style:left={`${place.left}px`}
      style:top={`${place.top}px`}
    >
      <span class="colour" style:background={shown(sampled.colour)}></span>
      <span>{words.target[target]}{sampled.paper ? ` — ${words.paper}` : ""}</span>
    </div>
  {/if}
</div>

<style>
  .eye-drop {
    position: absolute;
    inset: 0;
    /* Over the canvas and the pages on it, under every piece of the chrome. */
    z-index: 8;
    cursor: crosshair;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }

  .swatch {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 12px 5px 5px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    box-shadow: var(--shadow-md);
    color: var(--fg-strong);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    pointer-events: none;
  }

  .colour {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 1px solid var(--line);
  }
</style>
