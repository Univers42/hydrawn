<script lang="ts">
  import type { SceneBox } from "@osionos/draw-engine/types";
  import { VIDEO_WORDS } from "../video/words.ts";
  import BackWords from "./BackWords.svelte";
  import { BACK_WORDS } from "./backWords.ts";
  import { backLook, isTurned, type Card, type Turned, type Turning } from "./sceneBacks.ts";
  import { rootOf } from "./shadowRoot.ts";
  import { shortcutFor } from "./shortcutRegistry.ts";

  /**
   * The scenes as cards (`docs/reference/flip.md`): beside each one's name a button that
   * turns it over, and over the frame of each that is turned, the back — a sheet of paper
   * with what is said.
   *
   * Laid over the canvas where the engine says each frame is painted (`sceneBoxes`), and
   * taking no pointer: a press on a card is the board's to place (`sceneBacks.ts`), so the
   * wheel, a pan and two fingers go on under it.
   */
  let {
    scenes,
    buttons,
    tags,
    cards,
    turned,
    turning,
    asOne,
    board,
    quiet,
    writing,
    onTurn,
    drawing,
    onWriting,
    onTyped,
    onNote,
    onAbout,
    onHistory,
    onPicture,
  }: {
    /** The scenes in sight, in the film's order. */
    scenes: readonly SceneBox[];
    /** Those with room for the button beside their name. */
    buttons: ReadonlySet<string>;
    tags: ReadonlyMap<string, string>;
    /** Those that are turned over, by their id. */
    cards: ReadonlyMap<string, Card>;
    turned: Turned;
    /** Those that are turning now, and that there are too many for each to turn: they fade. */
    turning: Turning;
    asOne: boolean;
    /** The board's own colour: what is behind a card while it turns. */
    board: string;
    /** Something is being dragged or drawn: the buttons are not in its way. */
    quiet: boolean;
    /** The scene whose words are being written on its back. */
    writing: string | null;
    onTurn: (id: string) => void;
    /** Which drawing this is: it goes up with every change of the board. */
    drawing: number;
    onWriting: (id: string, on: boolean) => void;
    /** Something was typed on the back of a scene. */
    onTyped: (id: string) => void;
    onNote: (id: string, note: string) => void;
    onAbout: (id: string, about: string) => void;
    /** The board's own undo and redo, for words with nothing typed since they were kept. */
    onHistory: (step: "undo" | "redo") => void;
    /** Paints what is drawn in a scene, so many dots on its longer side, unless that is the
     *  picture `was` which is there; and says which it is. The engine does. */
    onPicture: (
      id: string,
      canvas: HTMLCanvasElement,
      longest: number,
      was: string,
    ) => string | undefined;
  } = $props();

  const boardCanvas = (at: Node): HTMLCanvasElement | null =>
    rootOf(at).querySelector<HTMLCanvasElement>(".canvas-host canvas");

  /** The drawing as the canvas has it now, for the front of a card while it turns. */
  function pictureOf(picture: HTMLCanvasElement, { x, y, width, height }: SceneBox): void {
    const canvas = boardCanvas(picture);
    if (!canvas || canvas.clientWidth === 0) return;
    const dots = canvas.width / canvas.clientWidth;
    // No more of it than the window shows: a scene gone close to is larger than the canvas.
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const wide = Math.min(canvas.clientWidth, x + width) - left;
    const high = Math.min(canvas.clientHeight, y + height) - top;
    if (wide <= 0 || high <= 0) return;
    picture.width = Math.ceil(wide * dots);
    picture.height = Math.ceil(high * dots);
    picture.style.cssText = `left:${left - x}px;top:${top - y}px;width:${wide}px;height:${high}px`;
    picture
      .getContext("2d")
      ?.drawImage(
        canvas,
        left * dots,
        top * dots,
        wide * dots,
        high * dots,
        0,
        0,
        picture.width,
        picture.height,
      );
  }

  let layer = $state<HTMLDivElement>();

  /** How long the cards have stood still when what is measured of them is. */
  const SETTLED_MS = 120;

  /** The longer side of the small picture, in dots: sharp on a phone at the size it has. */
  const PICTURE_DOTS = 320;

  /**
   * The small pictures of the fronts, one a frame: one of thousands of shapes takes as long as
   * all of a frame has. The engine paints again only what has changed.
   */
  let pictureWait = 0;
  function takePictures(pictures: HTMLCanvasElement[]): void {
    const of = `${drawing} ${board}`;
    const next = pictures.findIndex((picture) => picture.dataset.of !== of);
    if (next < 0) return;
    const picture = pictures[next]!;
    picture.dataset.of = of;
    const { picture: id = "", stamp = "" } = picture.dataset;
    const now = onPicture(id, picture, PICTURE_DOTS, stamp);
    picture.hidden = now === undefined;
    picture.dataset.stamp = now ?? "";
    pictureWait = requestAnimationFrame(() => takePictures(pictures.slice(next + 1)));
  }

  /**
   * What only a card at rest has done: the picture of its front taken again, and whether its
   * words are longer than it. That is measured, and of all the cards before any is changed:
   * one reading of the page, and none in a pan.
   */
  function settle(cards: HTMLElement): void {
    takePictures([...cards.querySelectorAll<HTMLCanvasElement>("[data-picture]")]);
    const fields = [...cards.querySelectorAll("textarea")];
    const longer = fields.map((field) => field.scrollHeight > field.clientHeight + 1);
    fields.forEach((field, i) => field.toggleAttribute("data-more", longer[i]));
  }

  $effect(() => {
    void [scenes, cards, writing, drawing, board];
    const still = setTimeout(() => layer && settle(layer), SETTLED_MS);
    return () => {
      clearTimeout(still);
      cancelAnimationFrame(pictureWait);
    };
  });

  const tip = (label: string): string => `${label} (${shortcutFor("video.turnScene")})`;
</script>

<div class="scene-backs" bind:this={layer}>
  {#each scenes as scene (scene.id)}
    {@const card = cards.get(scene.id)}
    <div
      class="scene"
      style:transform={`translate(${scene.x}px, ${scene.y}px)`}
      style:width={`${scene.width}px`}
      style:height={`${scene.height}px`}
      style:z-index={scene.layer}
    >
      {#if buttons.has(scene.id) || tags.has(scene.id)}
        <div class="over-name">
          <!-- As wide as the name the canvas paints here, and giving way before the button. -->
          <span class="name-room" style:width={`${scene.nameWidth}px`}></span>
          {#if buttons.has(scene.id)}
            <button
              type="button"
              class="turn"
              class:quiet
              aria-label={BACK_WORDS.button(scene.name)}
              aria-pressed={isTurned(turned, scene.id)}
              title={tip(isTurned(turned, scene.id) ? BACK_WORDS.front : BACK_WORDS.back)}
              data-turn={scene.id}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => onTurn(scene.id)}
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <!-- A sheet with words, its corner turned up. -->
                <path
                  d="M9.5 13.5H4A1.5 1.5 0 0 1 2.5 12V4A1.5 1.5 0 0 1 4 2.5h8A1.5 1.5 0 0 1 13.5 4v5.5"
                />
                <path d="M9.5 13.5v-2.5a1.5 1.5 0 0 1 1.5-1.5h2.5z" />
                <path d="M5.3 5.8h5.4M5.3 8.6h2.6" />
              </svg>
            </button>{/if}
          {#if tags.has(scene.id)}<span class="film-tag" aria-hidden="true"
              >{tags.get(scene.id)}</span
            >{/if}
        </div>
      {/if}
      {#if card}
        {@const look = backLook(scene.sheet, card.note.length, writing === scene.id)}
        {@const way = turning.get(scene.id)}
        <div class="card" class:as-one={asOne} data-way={way}>
          {#if way && !asOne}
            <!-- The board where the drawing was, while a picture of it turns away. -->
            <div class="bed" style:background={board}></div>
          {/if}
          <div class="leaf">
            {#if way && !asOne}
              <canvas class="front" aria-hidden="true" use:pictureOf={scene}></canvas>
            {/if}
            <div
              class="back"
              data-detail={look.detail}
              style:--words={`${look.words}px`}
              style:--aside={`${look.aside}px`}
              style:--head={`${look.head}px`}
              style:--pad={`${look.pad}px`}
              style:--lines={look.lines}
              style:border-radius={`${scene.radius}px`}
              role="group"
              aria-label={BACK_WORDS.card(scene.name)}
              data-back={scene.id}
            >
              <!-- Where the engine says there is room: of a scene gone close to, what is seen. -->
              <div
                class="sheet"
                style:left={`${scene.sheet.x}px`}
                style:top={`${scene.sheet.y}px`}
                style:width={`${scene.sheet.width}px`}
                style:height={`${scene.sheet.height}px`}
              >
                {#if look.detail === "whole"}
                  <header>
                    <span class="number">{scene.step}</span>
                    <span class="name">{scene.name}</span>
                    <span class="facts">
                      {#if card.lengthMs !== null}
                        <span>{VIDEO_WORDS.seconds(card.lengthMs / 1000)}</span>
                      {/if}
                      <span>{card.voiced ? BACK_WORDS.voice : BACK_WORDS.noVoice}</span>
                    </span>
                  </header>
                  <BackWords
                    id={scene.id}
                    note={card.note}
                    label={VIDEO_WORDS.script.sentence(scene.step)}
                    placeholder={BACK_WORDS.empty}
                    describedBy={card.holder === null ? undefined : `held-${scene.id}`}
                    writing={writing === scene.id}
                    onWriting={(on) => onWriting(scene.id, on)}
                    onTyped={() => onTyped(scene.id)}
                    {onNote}
                    onTurn={() => onTurn(scene.id)}
                    {onHistory}
                  />
                  <div class="shows" data-shows>
                    <div class="about">
                      <span class="part">{BACK_WORDS.shows}</span>
                      <BackWords
                        id={scene.id}
                        note={card.about}
                        label={BACK_WORDS.showsIn(scene.step)}
                        placeholder={BACK_WORDS.showsEmpty}
                        describedBy={card.holder === null ? undefined : `held-${scene.id}`}
                        lines
                        writing={writing === scene.id}
                        onWriting={(on) => onWriting(scene.id, on)}
                        onTyped={() => onTyped(scene.id)}
                        onNote={onAbout}
                        onTurn={() => onTurn(scene.id)}
                        {onHistory}
                      />
                    </div>
                    <canvas hidden aria-hidden="true" data-picture={scene.id}></canvas>
                  </div>
                  {#if card.holder !== null}
                    <p class="held" id={`held-${scene.id}`}>{BACK_WORDS.held(card.holder)}</p>
                  {/if}
                {:else if look.detail === "words"}
                  <p class="first" dir="auto">
                    <span class="number">{scene.step}</span>
                    {card.note || card.about || BACK_WORDS.empty}
                  </p>
                {:else if look.detail === "number"}
                  <span class="only">{scene.step}</span>
                {/if}
              </div>
            </div>
          </div>
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  /* Over the pages on the board (1) and under everything of the chrome (5 and up). */
  .scene-backs {
    position: absolute;
    inset: 0;
    z-index: 2;
    overflow: hidden;
    pointer-events: none;
  }

  .scene {
    position: absolute;
    top: 0;
    left: 0;
  }

  .film-tag {
    pointer-events: none;
    font-size: 11px;
    color: var(--muted);
    background: var(--chrome);
    max-width: 14ch;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .over-name {
    position: absolute;
    right: 0;
    bottom: 100%;
    left: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding-bottom: 2px;
  }

  .name-room {
    flex: 0 1 auto;
    min-width: 0;
  }

  .turn {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    /* On the drawing, and so on a plate of its own: a tint of the sheet is a tint of
       whatever is drawn under it here, and the icon was lost on a dark shape. */
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-sm);
    background: var(--chrome);
    color: var(--ink);
    pointer-events: auto;
  }

  .turn svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .turn:hover {
    background: var(--bg-hover);
  }

  .turn[aria-pressed="true"] {
    border-color: var(--fill);
    background: var(--fill);
    color: #fff;
  }

  .turn.quiet {
    pointer-events: none;
  }

  .card,
  .bed,
  .leaf {
    position: absolute;
    inset: 0;
  }

  .front {
    position: absolute;
    backface-visibility: hidden;
  }

  /*
    The turn, about the card's upright (`sceneBacks.ts` › `TURN_MS`). Laid flat again once it
    is over: nothing of a card at rest is turned, and its type is as sharp as the page's.
  */
  .card[data-way]:not(.as-one) {
    perspective: 1400px;
  }

  .card[data-way]:not(.as-one) .leaf {
    transform-style: preserve-3d;
    animation: card-turn-over 250ms ease-in-out both;
  }

  .card[data-way="back"]:not(.as-one) .leaf {
    animation-name: card-turn-back;
  }

  .card[data-way]:not(.as-one) .back {
    backface-visibility: hidden;
    transform: rotateY(180deg);
  }

  .card.as-one[data-way] .leaf {
    animation: card-fade-in 250ms ease both;
  }

  .card.as-one[data-way="back"] .leaf {
    animation-name: card-fade-out;
  }

  @keyframes card-turn-over {
    from {
      transform: rotateY(0deg);
    }
    to {
      transform: rotateY(180deg);
    }
  }

  @keyframes card-turn-back {
    from {
      transform: rotateY(180deg);
    }
    to {
      transform: rotateY(0deg);
    }
  }

  @keyframes card-fade-in {
    from {
      opacity: 0;
    }
  }

  @keyframes card-fade-out {
    to {
      opacity: 0;
    }
  }

  /* Less motion: the one side fades over the other, and nothing turns. */
  @media (prefers-reduced-motion: reduce) {
    .bed,
    .front {
      display: none;
    }

    .card[data-way]:not(.as-one) .leaf {
      animation: card-fade-in 250ms ease both;
    }

    .card[data-way="back"]:not(.as-one) .leaf {
      animation-name: card-fade-out;
    }

    .card[data-way]:not(.as-one) .back {
      transform: none;
    }
  }

  .back {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border: 1px solid var(--paper-line);
    background: var(--paper);
    color: var(--paper-ink);
    box-shadow: var(--shadow-sm);
  }

  .sheet {
    position: absolute;
    display: flex;
    flex-direction: column;
    gap: 8px;
    /* Told from the frame's corner, and not from inside the card's line. */
    margin: -1px;
    padding: var(--pad);
  }

  header {
    flex: none;
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: var(--head);
    line-height: 1.3;
  }

  /* Under what is said, which has three fifths of the height (`sceneBacks.ts` › `SAID`). */
  .shows {
    flex: 2 1 0;
    display: flex;
    gap: 10px;
    min-height: 0;
    padding-top: 6px;
    border-top: 1px solid var(--paper-line);
    --words: var(--aside);
  }

  .about {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .part {
    flex: none;
    font-size: 12px;
    line-height: 1.35;
    color: var(--paper-muted);
  }

  .shows canvas {
    flex: none;
    align-self: center;
    max-width: 40%;
    max-height: 100%;
    border: 1px solid var(--paper-line);
    border-radius: 3px;
  }

  /* What the card is about, of one too small to be written on. */
  [data-detail="words"] .sheet {
    padding: 8px;
  }

  .first {
    display: -webkit-box;
    margin: 0;
    overflow: hidden;
    font-size: var(--words);
    line-height: 1.3;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--lines);
    line-clamp: var(--lines);
  }

  .first .number {
    min-width: 0;
    padding: 0 5px;
    font-size: 12px;
  }

  [data-detail="number"] .sheet,
  [data-detail="blank"] .sheet {
    padding: 0;
  }

  .only {
    margin: auto;
    font-size: var(--words);
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .number {
    flex: none;
    min-width: 20px;
    padding: 1px 6px;
    border-radius: 99px;
    background: var(--fill);
    color: #fff;
    font-weight: 700;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .facts {
    flex: none;
    display: flex;
    gap: 10px;
    margin-left: auto;
    color: var(--paper-muted);
    font-variant-numeric: tabular-nums;
  }

  .held {
    flex: none;
    margin: 0;
    font-size: 12px;
    line-height: 1.35;
    color: var(--paper-muted);
  }

  /* Written on: the ring is the card's, whose whole face is the field. */
  .back:focus-within {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }

  .turn:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A finger's size: what is seen is 32 px, what is touched is 44. */
  @media (pointer: coarse) {
    .turn {
      width: 32px;
      height: 32px;
      border-radius: 8px;
    }

    .turn::after {
      content: "";
      position: absolute;
      inset: -7px;
    }
  }
</style>
