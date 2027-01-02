<script lang="ts">
  import FilmChip from "./FilmChip.svelte";
  import { flushSync, onMount, tick } from "svelte";
  import { sameMoment, type Moment } from "../video/scrub.ts";
  import type { LengthAnswer } from "../video/bandWrites.ts";
  import { clock } from "../video/script.ts";
  import { VIDEO_WORDS } from "../video/words.ts";
  import {
    MIN_SCALE,
    ZOOM_STEP,
    bandKey,
    blockRoom,
    dropIndex,
    dropLineMs,
    edgePull,
    endRoom,
    filmAsIs,
    filmMs,
    fitScale,
    isAway,
    momentAt,
    msAt,
    nudged,
    openingScale,
    pulled,
    tickStep,
    wavePath,
    wheelAlong,
    xOf,
    zoomAbout,
    type BandBlock,
    type BandKeyAct,
    type BandView,
  } from "./band.ts";
  import {
    AT_REST,
    bandGesture,
    type BandAct,
    type BandFact,
    type BandGrip,
  } from "./bandGesture.ts";
  import { BAND_WORDS } from "./bandWords.ts";
  import { keepFocus } from "./focusHandback.ts";
  import Icon from "./Icon.svelte";
  import { rootOf } from "./shadowRoot.ts";
  import { giveKeysBack } from "./textEditor.ts";

  /**
   * The timeline: a strip along the bottom of the board with the film in it, each scene as
   * wide as it lasts (`docs/reference/band.md`).
   *
   * It draws and it forwards. What a place means is `band.ts`, what a drag means is
   * `bandGesture.ts`, what is written is `video/bandWrites.ts`; the times are the engine's.
   * What it keeps to itself is how much of the film is shown and where the mark was left.
   */
  let {
    blocks,
    totalMs,
    selectedId,
    at,
    tablet = false,
    onPick,
    onLook,
    onOrder,
    onLength,
    onSeam,
    onNewVideo,
    onClose,
  }: {
    blocks: readonly BandBlock[];
    /** The film's length: the Download line's. */
    totalMs: number;
    /** The scene that is selected, and nothing else with it. */
    selectedId: string | null;
    /** The moment of the film the board shows; `null` while it is as it is drawn. */
    at: Moment | null;
    tablet?: boolean;
    onPick: (frameId: string) => void;
    onLook: (moment: Moment) => void;
    /** Moves a scene along the film; whether it did. */
    onOrder: (from: number, to: number) => boolean;
    /** Asks for a scene of so long; what came of it, `null` when it was not to be had. */
    onLength: (frameId: string, askedMs: number) => LengthAnswer | null;
    /** Has the camera glide or cut after a scene; whether it was written. */
    onSeam: (frameId: string, glide: boolean) => boolean;
    onNewVideo: () => void;
    onClose: () => void;
  } = $props();

  const words = BAND_WORDS;
  const seconds = (ms: number): string => VIDEO_WORDS.seconds(ms / 1000);
  const holdFocus = (event: MouseEvent): void => event.preventDefault();

  let band = $state<HTMLElement | null>(null);
  let scroller = $state<HTMLDivElement | null>(null);
  let track = $state<HTMLDivElement | null>(null);
  /** How wide the film is shown in, and what is left clear at each of its ends. */
  let width = $state(0);
  const PAD = 12;

  /** What came of the last thing done here, said under a screen reader's voice too. */
  let told = $state.raw({ text: "", film: "" });
  const film = $derived(filmAsIs(blocks));
  /** Not once the film is another, by an undo or by somebody else: it would be untrue. */
  const said = $derived(told.film === film ? told.text : "");
  /** After the write, and so of the film as it has become. */
  const tell = (text: string): void => void (told = { text, film });

  // --- how much of the film is shown --------------------------------------------------

  const last = $derived(blocks.at(-1));
  const endMs = $derived(last ? last.startMs + last.lengthMs : 0);
  let zoomed = $state.raw<BandView | null>(null);
  const view = $derived<BandView>(zoomed ?? { pxPerMs: MIN_SCALE });

  // Once, when the first scene is there: a scale that followed the film's length would
  // move the very block being stretched.
  $effect(() => {
    if (blocks.length === 0) zoomed = null;
    else if (zoomed === null && width > 0) {
      zoomed = { pxPerMs: openingScale(endMs, width - 2 * PAD) };
    }
  });

  /** Zooms, the moment `x` pixels into what is shown staying under it. */
  function zoomBy(factor: number, x: number): void {
    if (!scroller) return;
    const next = zoomAbout(view, scroller.scrollLeft, x - PAD, factor);
    flushSync(() => (zoomed = next.view));
    scroller.scrollLeft = next.scrollLeft;
  }

  /** The mark holds still while it is in sight, else the middle does. */
  function zoomFromButton(factor: number): void {
    const markX = xOf(markMs, view) + PAD - (scroller?.scrollLeft ?? 0);
    zoomBy(factor, markX >= 0 && markX <= width ? markX : width / 2);
  }

  function fitAll(): void {
    zoomed = { pxPerMs: fitScale(endMs, width - 2 * PAD) };
  }

  // Not `onwheel`: Svelte's is passive, and the browser would zoom the whole page.
  $effect(() => {
    const whole = band;
    if (!whole) return;
    const onWheel = (event: WheelEvent): void => {
      const zooms = event.ctrlKey || event.metaKey;
      const along = zooms ? 0 : wheelAlong(event, width);
      if (!zooms && along === 0) return;
      event.preventDefault();
      if (!scroller || gesture.kind !== "idle" || blocks.length === 0) return;
      if (!zooms) {
        scroller.scrollLeft += along;
        return;
      }
      const x = event.clientX - scroller.getBoundingClientRect().left;
      zoomBy(Math.exp(-event.deltaY * 0.002), x);
    };
    whole.addEventListener("wheel", onWheel, { passive: false });
    return () => whole.removeEventListener("wheel", onWheel);
  });

  /** Scrolls no more than it takes to show from `fromMs` to `toMs`, the start before all. */
  function bringInSight(fromMs: number, toMs: number): void {
    if (!scroller) return;
    const left = xOf(fromMs, view);
    const right = xOf(toMs, view) + 2 * PAD;
    if (right > scroller.scrollLeft + width) scroller.scrollLeft = right - width;
    if (left < scroller.scrollLeft) scroller.scrollLeft = left;
  }

  const ticks = $derived.by(() => {
    if (zoomed === null) return [];
    const step = tickStep(view.pxPerMs, endMs);
    return Array.from({ length: Math.floor(endMs / step) + 1 }, (_, index) => ({
      ms: index * step,
      text: step < 1000 ? words.clock(index * step) : clock(index * step),
    }));
  });

  // --- the mark -----------------------------------------------------------------------

  /** Where it was left: in its scene, so it stays there when the scenes change places. */
  let rest = $state.raw<Moment | null>(null);
  $effect(() => {
    if (at) rest = at;
  });
  const moment = $derived.by<Moment | null>(() => {
    const is = at ?? rest;
    if (is && blocks.some((block) => block.frameId === is.frameId)) return is;
    return blocks[0] ? { frameId: blocks[0].frameId, tMs: 0 } : null;
  });
  const markMs = $derived(filmMs(blocks, moment));
  const marked = $derived(blocks.find((block) => block.frameId === moment?.frameId));

  function look(next: Moment | null | undefined): void {
    if (!next) return;
    rest = next;
    onLook(next);
  }

  // --- the pointer --------------------------------------------------------------------

  let gesture = $state.raw(AT_REST);
  /** Where the pointer last moved to, for a drag held still over the timeline's edge. */
  let pointer: PointerAt | null = null;
  type PointerAt = Pick<PointerEvent, "pointerId" | "clientX" | "clientY">;
  /** The click that follows a press has been answered by the press. */
  let pressed = false;

  function placeOf(event: PointerAt) {
    const x = event.clientX - (track?.getBoundingClientRect().left ?? 0);
    const away = band !== null && isAway(event.clientY, band.getBoundingClientRect());
    return { pointerId: event.pointerId, x, ms: msAt(x, view), away };
  }

  function feed(fact: BandFact): void {
    const next = bandGesture(gesture, fact);
    gesture = next.state;
    if (next.act) perform(next.act, fact.kind === "move");
  }

  function press(event: PointerEvent, grip: BandGrip): void {
    if (event.button !== 0) return;
    pressed = true;
    pointer = null;
    tell("");
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    feed({ kind: "press", touch: event.pointerType === "touch", grip, ...placeOf(event) });
  }

  function onPointerMove(event: PointerEvent): void {
    if (gesture.kind === "idle") return;
    const { pointerId, clientX, clientY } = event;
    pointer = { pointerId, clientX, clientY };
    feed({ kind: "move", ...placeOf(event) });
  }

  function perform(act: BandAct, held: boolean): void {
    if (act.act === "look") {
      const next = momentAt(blocks, act.ms);
      // A drag up and down, or through a glide, is at the same moment: it is shown already,
      // and its voice was heard. A press asks for it again.
      if (!held || !sameMoment(next, at)) look(next);
      return;
    }
    const from = blocks.findIndex((block) => block.frameId === act.frameId);
    const block = blocks[from];
    // Somebody else took the scene away while it was held.
    if (!block) return;
    activeId = act.frameId;
    if (act.act === "pick") onPick(act.frameId);
    else if (act.act === "order") move(from, dropIndex(blocks, from, act.ms));
    else stretch(block, act.endMs - block.startMs);
  }

  function move(from: number, to: number): void {
    if (from !== to && onOrder(from, to)) tell(words.moved(to + 1, blocks.length));
  }

  function stretch(block: BandBlock, askedMs: number): void {
    const answer = onLength(block.frameId, askedMs);
    if (!answer) return tell("");
    const length = seconds(answer.lengthMs);
    if (answer.kept === "drawing") tell(words.keptDrawing(length));
    else if (answer.kept === "moving") tell(words.keptMoving(length));
    else if (answer.kept === "pen") tell(words.keptPen(length));
    else tell(words.lasts(block.number, length));
  }

  function turnSeam(block: BandBlock): void {
    activeId = block.frameId;
    const glide = !block.glides;
    if (!onSeam(block.frameId, glide)) tell("");
    else tell(glide ? words.nowGlides(block.number) : words.nowCuts(block.number));
  }

  /** Where the block being dragged would land. */
  const dropMs = $derived.by(() => {
    if (gesture.kind !== "moving" || gesture.what !== "order" || gesture.away) return null;
    const id = gesture.frameId;
    const from = blocks.findIndex((block) => block.frameId === id);
    return from < 0 ? null : dropLineMs(blocks, from, dropIndex(blocks, from, gesture.ms));
  });
  /** The scene whose end is being dragged, and how far the film may be pulled for it. */
  const stretched = $derived.by(() => {
    if (gesture.kind !== "moving" || gesture.what !== "length") return null;
    const id = gesture.frameId;
    const block = blocks.find((each) => each.frameId === id);
    return block ? { block, room: endRoom(block, view) } : null;
  });
  /** Where that end is, and how long a scene that asks for. */
  const asked = $derived.by(() => {
    if (!stretched || gesture.kind !== "moving" || gesture.what !== "length") return null;
    if (gesture.away) return null;
    const { block } = stretched;
    const ms = Math.max(block.startMs, gesture.ms);
    return { ms, lengthMs: ms - block.startMs };
  });
  const draggedId = $derived(
    gesture.kind === "moving" && gesture.what === "order" ? gesture.frameId : null,
  );

  /** What a scene too short to be drawn has beside it: its box, and its end after that. */
  const SLIVER_PX = $derived(tablet ? 54 : 24);
  /** How wide the film is laid out: with room to pull it while its last end is dragged. */
  const filmPx = $derived.by(() => {
    const wide = Math.max(xOf(endMs, view), last ? xOf(last.startMs, view) + SLIVER_PX : 0);
    return Math.max(wide + 2 * PAD, stretched ? stretched.room.most + width : 0);
  });

  // A drag held near either edge pulls the film along under it.
  const dragging = $derived(gesture.kind === "moving");
  $effect(() => {
    if (!dragging) return;
    let frame = requestAnimationFrame(function pull() {
      frame = requestAnimationFrame(pull);
      if (!pointer || !scroller || placeOf(pointer).away) return;
      const by = edgePull(pointer.clientX - scroller.getBoundingClientRect().left, width);
      const before = scroller.scrollLeft;
      if (by !== 0) {
        scroller.scrollLeft = stretched ? pulled(before, by, stretched.room) : before + by;
      }
      if (scroller.scrollLeft !== before) feed({ kind: "move", ...placeOf(pointer) });
    });
    return () => cancelAnimationFrame(frame);
  });

  /**
   * Escape while something here is being dragged: the drag is given up and the key goes no
   * further. Heard on the window, before anything else is: a pointer takes no focus here, so
   * the keys may be the board's, a field's, or nobody's on a page just opened. A moment
   * being looked at is let go by the chrome's own Escape, so that key passes.
   */
  function cancelDrag(event: KeyboardEvent): void {
    if (event.key !== "Escape" || gesture.kind === "idle") return;
    const looking = gesture.kind === "moving" && gesture.what === "mark";
    feed({ kind: "cancel" });
    if (looking) return;
    event.preventDefault();
    event.stopPropagation();
  }

  // --- the keys -----------------------------------------------------------------------

  /** The one block Tab stops at: the last one touched, else the selected, else the first. */
  let activeId = $state<string | null>(null);
  $effect(() => {
    if (selectedId !== null) activeId = selectedId;
  });
  const activeBlock = $derived(blocks.find((block) => block.frameId === activeId) ?? blocks[0]);

  const blockButton = (frameId: string | undefined): HTMLElement | null =>
    frameId === undefined
      ? null
      : (band?.querySelector<HTMLElement>(`.block[data-scene="${CSS.escape(frameId)}"]`) ?? null);

  async function focusBlock(frameId: string): Promise<void> {
    activeId = frameId;
    await tick();
    blockButton(frameId)?.focus({ preventScroll: true });
    const block = blocks.find((each) => each.frameId === frameId);
    if (block) bringInSight(block.startMs, block.startMs + block.lengthMs);
  }

  function lookByKey(next: Moment | null | undefined): void {
    look(next);
    bringInSight(markMs, markMs);
  }

  function onMarkKey(act: BandKeyAct): void {
    if (act.act === "nudge") lookByKey(nudged(blocks, moment, act.byMs));
    if (act.act !== "look") return;
    const here = blocks.findIndex((block) => block.frameId === moment?.frameId);
    if (act.to === "end") lookByKey(momentAt(blocks, endMs));
    else {
      const to = { start: 0, before: Math.max(0, here - 1), after: here + 1 }[act.to];
      const there = blocks[to];
      lookByKey(there && { frameId: there.frameId, tMs: 0 });
    }
  }

  function onBlockKey(act: BandKeyAct, frameId: string): void {
    const from = blocks.findIndex((block) => block.frameId === frameId);
    const block = blocks[from];
    if (!block) return;
    const most = blocks.length - 1;
    if (act.act === "pick") onPick(frameId);
    else if (act.act === "length") stretch(block, block.lengthMs + act.byMs);
    else if (act.act === "go") {
      const to = { before: from - 1, after: from + 1, first: 0, last: most }[act.to];
      void focusBlock(blocks[Math.min(Math.max(to, 0), most)]!.frameId);
    } else if (act.act === "move") {
      move(from, Math.min(Math.max(from + act.by, 0), most));
      // Its button is another place in the list now, and lost the focus on the way.
      void focusBlock(frameId);
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const frameId = target.dataset.scene;
    const on = target.getAttribute("role") === "slider" ? "mark" : frameId ? "block" : "other";
    const act = bandKey(event, on);
    if (!act) return;
    event.preventDefault();
    event.stopPropagation();
    if (act.act === "leave") giveKeysBack(rootOf(band));
    else if (frameId) onBlockKey(act, frameId);
    else onMarkKey(act);
  }

  // --- the focus ----------------------------------------------------------------------

  /** To where the focus was as this opened: its button, when that was pressed by a key. */
  let handBack: (() => void) | null = null;
  onMount(() => {
    handBack = keepFocus(rootOf(band));
  });

  /** Opened by a key: the keys are the timeline's, on the scene she would start from. */
  export function takeKeys(): void {
    const into =
      blockButton(activeBlock?.frameId) ?? band?.querySelector<HTMLElement>(".empty button");
    into?.focus();
  }

  /** About to go: the keys, if they are here, go back to where they came from — or
   *  `toBoard`, when its button goes with it. */
  export function giveKeys(toBoard = false): void {
    const root = rootOf(band);
    if (!band?.contains(root.activeElement)) return;
    if (handBack && !toBoard) handBack();
    else giveKeysBack(root);
  }
</script>

<svelte:window
  onkeydowncapture={cancelDrag}
  onpointermove={onPointerMove}
  onpointerup={(event) => feed({ kind: "lift", ...placeOf(event) })}
  onpointercancel={() => feed({ kind: "cancel" })}
/>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (its keys are its controls') -->
<section
  bind:this={band}
  id="timeline"
  class="draw-panel band"
  class:tablet
  data-viewport-ui="bottom"
  data-own-keys
  aria-label={words.title}
  onkeydown={onKeydown}
>
  <div class="head">
    <h2>{words.title}</h2>
    <FilmChip compact />
    {#if blocks.length > 0}
      <span class="time">{words.time(words.clock(markMs), words.clock(totalMs))}</span>
    {/if}
    <p class="said" role="status" title={said || undefined}>{said}</p>
    {#if blocks.length > 0}
      <button
        type="button"
        class="tool"
        aria-label={words.zoomOut}
        title={words.zoomOut}
        onmousedown={holdFocus}
        onclick={() => zoomFromButton(1 / ZOOM_STEP)}><Icon name="zoomOut" size={15} /></button
      >
      <button
        type="button"
        class="tool"
        aria-label={words.zoomIn}
        title={words.zoomIn}
        onmousedown={holdFocus}
        onclick={() => zoomFromButton(ZOOM_STEP)}><Icon name="zoomIn" size={15} /></button
      >
      <button
        type="button"
        class="tool"
        aria-label={words.fit}
        title={words.fit}
        onmousedown={holdFocus}
        onclick={fitAll}><Icon name="fit" size={15} /></button
      >
    {/if}
    <button
      type="button"
      class="tool close"
      aria-label={words.close}
      title={words.close}
      onmousedown={holdFocus}
      onclick={onClose}>×</button
    >
  </div>

  {#if blocks.length === 0}
    <div class="empty">
      <p>{words.empty}</p>
      <button type="button" onmousedown={holdFocus} onclick={onNewVideo}>{words.newVideo}</button>
    </div>
  {:else}
    <div class="scroll" bind:this={scroller} bind:clientWidth={width}>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="film" style:width="{filmPx}px" style:--pad="{PAD}px" onmousedown={holdFocus}>
        <div
          class="ruler"
          aria-hidden="true"
          onpointerdown={(event) => press(event, { on: "ruler" })}
        >
          {#each ticks as tick (tick.ms)}
            <span class="tick" style:left="{PAD + xOf(tick.ms, view)}px">{tick.text}</span>
          {/each}
        </div>

        <!-- Before the scenes in the page, over them on the screen: Tab comes to it first. -->
        <div class="mark" class:up={at !== null} style:left="{PAD + xOf(markMs, view)}px">
          <div
            class="knob"
            role="slider"
            tabindex="0"
            aria-label={words.mark}
            aria-valuemin="0"
            aria-valuemax={Math.round(endMs)}
            aria-valuenow={Math.round(markMs)}
            aria-valuetext={words.markAt(
              words.clock(markMs),
              marked?.number ?? 1,
              marked?.name ?? "",
            )}
            onpointerdown={(event) => press(event, { on: "ruler" })}
          ></div>
        </div>

        <div class="track" bind:this={track}>
          <ol>
            {#each blocks as block, index (block.frameId)}
              {@const wide = xOf(block.lengthMs, view)}
              {@const room = blockRoom(wide, block.number, tablet)}
              {@const selected = block.frameId === selectedId}
              {@const inHand = selected || block === activeBlock}
              {@const next = blocks[index + 1]}
              {@const says = words.block(
                block.number,
                block.name,
                seconds(block.lengthMs),
                block.voice !== null,
              )}
              <li
                class:sliver={room.sliver}
                style:left="{xOf(block.startMs, view)}px"
                style:width="{wide}px"
              >
                <button
                  type="button"
                  class="block"
                  class:lifted={block.frameId === draggedId}
                  data-scene={block.frameId}
                  aria-pressed={selected}
                  aria-label={says}
                  aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Shift+ArrowLeft Shift+ArrowRight"
                  title={says}
                  tabindex={block === activeBlock ? 0 : -1}
                  onfocus={() => (activeId = block.frameId)}
                  onpointerdown={(event) =>
                    press(event, {
                      on: "block",
                      frameId: block.frameId,
                      drags: selected || event.pointerType !== "touch",
                    })}
                  onclick={(event) => {
                    // A screen reader's press is a click and nothing before it.
                    if (!pressed || event.detail === 0) onPick(block.frameId);
                    pressed = false;
                  }}
                >
                  {#if block.drawMs > 0}
                    <span class="drawn" style:width="{xOf(block.drawMs, view)}px"></span>
                  {/if}
                  {#if room.number}<span class="number">{block.number}</span>{/if}
                  {#if room.words}
                    <span class="name">{block.name}</span>
                    <span class="length">{seconds(block.lengthMs)}</span>
                  {/if}
                </button>
                <!-- For a finger, on the scene that is picked and no other, as a drag of the
                     block is: a swipe that starts on the end of another is the scroll's. -->
                {#if selected || (!tablet && (room.handles || inHand))}
                  <span
                    class="end"
                    aria-hidden="true"
                    onpointerdown={(event) =>
                      press(
                        event,
                        selected || event.pointerType !== "touch"
                          ? {
                              on: "end",
                              frameId: block.frameId,
                              endMs: block.startMs + block.lengthMs,
                            }
                          : { on: "block", frameId: block.frameId, drags: false },
                      )}
                  ></span>
                {/if}
                {#if block.voice}
                  {@const heard = xOf(block.voice.playedMs, view)}
                  {@const tall = tablet ? 34 : 28}
                  <div class="under">
                    <svg
                      class="wave"
                      class:away={!block.voice.here}
                      width={heard}
                      height={tall}
                      aria-hidden="true"
                    >
                      <path d={wavePath(block.voice, heard, tall)} />
                    </svg>
                  </div>
                {/if}
                {#if next && (room.handles || inHand)}
                  <button
                    type="button"
                    class="seam"
                    style:left="{wide + xOf(next.flyMs, view) / 2}px"
                    aria-label={block.glides
                      ? words.glides(block.number)
                      : words.cuts(block.number)}
                    title={block.glides ? words.glides(block.number) : words.cuts(block.number)}
                    tabindex={block === activeBlock ? 0 : -1}
                    onclick={() => turnSeam(block)}
                    ><Icon name={block.glides ? "seamGlide" : "seamCut"} size={13} /></button
                  >
                {/if}
              </li>
            {/each}
          </ol>

          {#if dropMs !== null}
            <div class="drop" style:left="{xOf(dropMs, view)}px"></div>
          {/if}
          {#if asked}
            <div class="drop asks" style:left="{xOf(asked.ms, view)}px">
              <span class="asked" class:after={xOf(asked.ms, view) < 100}
                >{words.asked(seconds(asked.lengthMs))}</span
              >
            </div>
          {/if}
        </div>
      </div>
    </div>
  {/if}
</section>

<style>
  /*
    Its height is `--band-height`, on the chrome's root (`draw-chrome.css`): what stands at
    the bottom of the screen moves up by it. The rows add up to that, borders included.
  */
  .band {
    --head: 32px;
    --ruler: 20px;
    --blocks: 40px;
    --waves: 34px;
    position: absolute;
    left: 14px;
    right: 14px;
    bottom: var(--band-foot);
    height: var(--band-height);
    z-index: 20;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: var(--ink);
    font-size: 11px;
  }

  .band.tablet {
    --head: 44px;
    --ruler: 32px;
    --blocks: 48px;
    --waves: 40px;
  }

  /* Which has the keys, the board or this: seen from across the screen. */
  .band:has(:focus-visible) {
    border-color: var(--focus);
  }

  .head {
    flex: none;
    height: var(--head);
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0 6px 0 12px;
  }

  h2 {
    margin: 0;
    font-size: 12px;
    font-weight: 700;
    color: var(--fg-strong);
  }

  .time {
    margin-left: 8px;
    color: var(--fg-strong);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .said {
    flex: 1;
    min-width: 0;
    margin: 0 8px;
    overflow: hidden;
    color: var(--fg-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tool {
    flex: none;
    width: 26px;
    height: 26px;
    display: grid;
    place-items: center;
    border-radius: var(--r-sm);
  }

  .tablet .tool {
    width: 40px;
    height: 40px;
  }

  .tool:hover {
    background: var(--bg-hover);
  }

  .close {
    font-size: 17px;
    line-height: 1;
  }

  .empty {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 0 12px;
    font-size: 12px;
  }

  .empty p {
    margin: 0;
  }

  .empty button {
    flex: none;
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    color: var(--fg-strong);
    font-weight: 600;
  }

  .tablet .empty button {
    height: 40px;
  }

  .empty button:hover {
    background: var(--bg-hover);
  }

  /* It scrolls in here and nowhere else: at its end the page does not take the swipe over. */
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: contain;
    scrollbar-width: thin;
    touch-action: pan-x;
  }

  .film {
    position: relative;
    min-width: 100%;
    /* What is asked for past the film's end makes nothing to scroll to. */
    overflow-x: clip;
    height: calc(var(--ruler) + var(--blocks) + var(--waves));
  }

  .ruler {
    position: absolute;
    inset: 0 0 auto;
    height: var(--ruler);
    overflow: hidden;
    border-bottom: 1px solid var(--line);
    cursor: ew-resize;
    touch-action: none;
  }

  .tick {
    position: absolute;
    bottom: 0;
    height: 100%;
    display: flex;
    align-items: flex-end;
    padding: 0 0 3px 9px;
    border-left: 1px solid var(--line);
    color: var(--muted);
    font-size: 10px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .track {
    position: absolute;
    top: var(--ruler);
    bottom: 0;
    left: var(--pad);
    right: var(--pad);
  }

  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    position: absolute;
    top: 3px;
    height: calc(var(--blocks) + var(--waves) - 3px);
  }

  .block {
    position: relative;
    isolation: isolate;
    width: 100%;
    height: calc(var(--blocks) - 5px);
    display: flex;
    align-items: center;
    gap: 6px;
    overflow: hidden;
    padding: 0 6px;
    border: 1px solid var(--muted);
    border-radius: var(--r-sm);
    background: var(--bg-hover);
    color: var(--fg-strong);
    cursor: grab;
    touch-action: pan-x;
    white-space: nowrap;
  }

  /* Picked, it can be dragged by a finger: any other is part of the scroll. */
  .block[aria-pressed="true"] {
    border: 2px solid var(--accent);
    padding: 0 5px;
    touch-action: none;
  }

  /* Inside its edge: the scroll cuts off what stands out of it. */
  .block:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -4px;
  }

  .block.lifted {
    opacity: 0.55;
    cursor: grabbing;
  }

  /* What is drawn in it: the part no dragged end can cut. Under the words and the focus's
     outline, inside a block that is a layer of its own. Edged below, not at its end: a
     line there would strike through the name. */
  .drawn {
    position: absolute;
    z-index: -1;
    inset: 0 auto 0 0;
    background: var(--accent-subtle);
    border-bottom: 3px solid var(--accent);
  }

  .number {
    font-weight: 700;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
  }

  .length {
    padding-right: 6px;
    font-variant-numeric: tabular-nums;
  }

  /* The end is taken inside the block, the seam in the row under it: a finger on one is
     never on the other. */
  .end {
    position: absolute;
    top: 0;
    right: 0;
    width: 10px;
    height: calc(var(--blocks) - 5px);
    cursor: ew-resize;
    touch-action: pan-x;
  }

  .block[aria-pressed="true"] + .end {
    touch-action: none;
  }

  /* A finger's, and never all there is of a narrow block: what is left is what drags it. */
  .tablet .end {
    width: min(40px, 45%);
  }

  /* Over the start of the next, and its end after it: neither is on the scene before. */
  .sliver {
    z-index: 1;
  }

  .sliver .end {
    right: auto;
    left: 14px;
  }

  .tablet .sliver .end {
    width: 40px;
  }

  .end::after {
    content: "";
    position: absolute;
    top: 25%;
    right: 3px;
    width: 3px;
    height: 50%;
    border-radius: 2px;
    background: var(--muted);
  }

  .tablet .end::after {
    right: 6px;
    width: 4px;
  }

  .end:hover::after,
  .block[aria-pressed="true"] + .end::after {
    background: var(--accent);
  }

  /* A voice longer than its scene is cut where the scene ends, as it is when it is heard. */
  .under {
    position: absolute;
    top: calc(var(--blocks) - 2px);
    left: 0;
    right: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .wave {
    display: block;
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.6;
  }

  /* Its sound is still on its way (`SceneVoiceRow.svelte`). */
  .wave.away {
    stroke: var(--muted);
    opacity: 0.45;
  }

  .seam {
    position: absolute;
    top: var(--blocks);
    width: 24px;
    height: 24px;
    margin-left: -12px;
    display: grid;
    place-items: center;
    border: 1px solid var(--muted);
    border-radius: 50%;
    background: var(--surface);
    color: var(--fg-strong);
    z-index: 1;
  }

  .tablet .seam {
    width: 28px;
    height: 28px;
    margin-left: -14px;
  }

  /* As large as a finger, whatever is drawn. */
  .tablet .seam::before {
    content: "";
    position: absolute;
    top: 50%;
    left: 50%;
    width: 40px;
    height: 40px;
    transform: translate(-50%, -50%);
  }

  .seam:hover {
    background: var(--bg-hover);
  }

  .drop {
    position: absolute;
    top: 0;
    height: var(--blocks);
    width: 3px;
    margin-left: -1.5px;
    border-radius: 2px;
    background: var(--accent);
    pointer-events: none;
    z-index: 2;
  }

  .drop.asks {
    height: 100%;
    width: 1px;
    margin-left: -0.5px;
  }

  .asked {
    position: absolute;
    top: var(--blocks);
    right: 6px;
    padding: 2px 6px;
    border: 1px solid var(--accent);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    white-space: nowrap;
  }

  .asked.after {
    right: auto;
    left: 6px;
  }

  .mark {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 0;
    border-left: 2px solid var(--accent);
    margin-left: -1px;
    pointer-events: none;
    z-index: 3;
  }

  .knob {
    position: absolute;
    top: 2px;
    left: -8px;
    width: 14px;
    height: 14px;
    border: 2px solid var(--accent);
    border-radius: 50%;
    background: var(--surface);
    cursor: ew-resize;
    pointer-events: auto;
    touch-action: none;
  }

  /* Filled while the board shows that moment, hollow while it is as it is drawn. */
  .mark.up .knob {
    background: var(--accent);
  }

  .knob:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .tablet .knob {
    top: 4px;
    left: -11px;
    width: 20px;
    height: 20px;
  }

  .tablet .knob::before {
    content: "";
    position: absolute;
    inset: -10px;
  }

  @media (prefers-reduced-motion: reduce) {
    .band,
    .band button {
      transition: none;
    }
  }
</style>
