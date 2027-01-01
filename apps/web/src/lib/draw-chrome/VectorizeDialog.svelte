<script lang="ts">
  /**
   * Vectorize an image already on the board: trace it, show the trace, put it in its place.
   *
   * The trace runs in a Web Worker (`TraceWorker`), so the board stays live and Cancel
   * is immediate. Each change of preset or slider retraces — sliders after a pause, so a
   * drag is one trace, not thirty. The insert is one engine call, one undo step. The
   * numbers behind the presets and the caps are in `./vectorize.ts`.
   *
   * **Drawn lines** is the third way in: the picture read as a drawing — the strokes a
   * pen would draw it with and its colour areas — by the same worker, once, with nothing
   * to set (`docs/reference/vectorize.md` › "Drawn lines"). It has its own count and its
   * own preview, and it says what it could not turn into lines.
   *
   * **Use its own shapes** is offered first, and chosen, for an SVG whose document could be
   * read (`svgShapes.ts`): nothing is traced for it, and the engine says what it comes to.
   */
  import { onMount } from "svelte";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import {
    TraceCancelled,
    TraceWorker,
    svgDataUrl,
    type OwnShapes,
    type PlanResult,
    type TracePreset,
    type TraceResult,
  } from "@osionos/draw-engine/vectorize";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { scaledToFit } from "./imageFile.ts";
  import { planBitmap, sizedBitmap } from "./drawPlans.ts";
  import { takeFocus } from "./focusHandback.ts";
  import { isSvg, readSvgShapes, type SvgReading } from "./svgShapes.ts";
  import {
    DIAL_RANGE,
    LINES_WORDS,
    OWN_WORDS,
    PRESETS,
    TRACE_MAX_SIDE,
    VECTORIZE_LIMITS,
    dialApplies,
    insertAsOptions,
    insertBlocker,
    linesBlocker,
    linesLine,
    linesNotes,
    overallProgress,
    ownBlocker,
    ownLine,
    ownNotes,
    presetChoice,
    refusalMessage,
    statsLine,
    traceConfig,
    type Dials,
    type InsertAs,
  } from "./vectorize.ts";

  let {
    engine,
    imageId,
    onDark = false,
    onClose,
  }: {
    engine: DrawEngine | null;
    imageId: string;
    /** The board's sheet is dark, and a colour on it is painted as it is stored. */
    onDark?: boolean;
    onClose: () => void;
  } = $props();

  /** A slider waits this long after the last move before tracing. */
  const SETTLE_MS = 300;

  const SLIDERS: Array<{ dial: keyof Dials; label: string; less: string; more: string }> = [
    { dial: "colours", label: "Colours", less: "Fewer", more: "More" },
    { dial: "detail", label: "Detail", less: "Less", more: "More" },
    { dial: "smoothness", label: "Smoothness", less: "Sharp", more: "Smooth" },
  ];

  let preset = $state<TracePreset>("photo");
  let dials = $state<Dials>({ ...presetChoice("photo").dials });
  let insertAs = $state<InsertAs>("shapes");
  let keepOriginal = $state(false);

  let status = $state<"loading" | "tracing" | "ready" | "cancelled" | "failed">("loading");
  let progress = $state({ label: "Reading the picture", value: 0 });
  let result = $state<TraceResult | null>(null);
  let previewUrl = $state<string | null>(null);
  let problem = $state<string | null>(null);
  let inserting = $state(false);

  /** The picture read as a drawing: its count and a picture of it. Read once. */
  let plan = $state<PlanResult | null>(null);
  let planUrl = $state<string | null>(null);
  let planning = $state(false);
  const asLines = $derived(insertAs === "lines");

  /** An SVG's own shapes, what they come to and a picture of them; none for a bitmap. */
  let own = $state.raw<(SvgReading & { says: OwnShapes }) | null>(null);
  let ownUrl = $state<string | null>(null);
  const asOwn = $derived(insertAs === "own" && own !== null);
  /** The two that are read as they are, with nothing to set. */
  const noDials = $derived(asLines || asOwn);

  const blocker = $derived.by(() => {
    if (asOwn) return own ? ownBlocker(own.says) : null;
    if (asLines) return plan ? linesBlocker(plan.stats) : null;
    return result ? insertBlocker(result.stats, insertAs, preset) : null;
  });
  /** What of the picture does not come through. */
  const notes = $derived.by(() => {
    if (asOwn && own) {
      const dark = onDark && own.says.lines > 0 ? [LINES_WORDS.dark] : [];
      return [...dark, ...ownNotes(own.unread)];
    }
    return asLines && plan ? linesNotes(plan.stats, LINES_WORDS, onDark) : [];
  });
  const busy = $derived(
    !asOwn && (asLines ? planning : status === "tracing" || status === "loading"),
  );
  const canInsert = $derived(
    (asOwn || (asLines ? plan !== null && !planning : status === "ready" && result !== null)) &&
      blocker === null &&
      !inserting &&
      engine !== null,
  );

  let card: HTMLDivElement | undefined;
  let bitmap: ImageBitmap | null = null;
  /** The picture as it was decoded: what its lines are read off, at a size of their own. */
  let picture: HTMLImageElement | null = null;
  let tracer: TraceWorker | null = null;
  /**
   * The worker the lines are read in. Its own, because the lines are read at their own
   * size — a small picture twice over (`drawPlans.ts` › `planSize`) — and are not the
   * trace's to cancel.
   */
  let linesTracer: Promise<TraceWorker> | null = null;
  let opening: Promise<TraceWorker> | null = null;
  let settle: ReturnType<typeof setTimeout> | undefined;
  /** Counts trace requests: only the newest one's result is shown. */
  let requested = 0;
  let closed = false;
  /** Whether somebody has chosen how it is to be inserted: what was chosen already too. */
  let picked = false;

  onMount(() => {
    // The card takes the focus and hands it back on close — `takeFocus`, and why it is
    // two things and not one, in `focusHandback.ts`. Opened from the canvas menu, which is
    // gone by the time this mounts, so the hand-back falls to the board.
    const handBack = takeFocus(card);
    void start();
    return () => {
      handBack();
      closed = true;
      clearTimeout(settle);
      tracer?.terminate();
      void opening?.then((worker) => worker.terminate()).catch(() => undefined);
      void linesTracer?.then((worker) => worker.terminate()).catch(() => undefined);
      bitmap?.close();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (planUrl) URL.revokeObjectURL(planUrl);
      if (ownUrl) URL.revokeObjectURL(ownUrl);
    };
  });

  /** An SVG's own shapes, read off its document and chosen: they are what it is. */
  async function readOwn(): Promise<void> {
    const dataUrl = engine?.pictureOf(imageId);
    if (!engine || !dataUrl || !isSvg(dataUrl)) return;
    const read = await readSvgShapes(dataUrl).catch(() => null);
    const says = read && engine.ownShapes(read.shapes);
    if (!read || !says || closed) return;
    own = { ...read, says };
    ownUrl = URL.createObjectURL(new Blob([says.preview], { type: "image/svg+xml" }));
    // Not under somebody who has already chosen, and not when there is nothing in it.
    if (!picked && ownBlocker(says) === null) insertAs = "own";
  }

  async function start(): Promise<void> {
    void readOwn();
    try {
      bitmap = await loadBitmap();
    } catch {
      status = "failed";
      problem = "The picture could not be read. It may not have finished arriving yet.";
      return;
    }
    if (closed) return;
    // Chosen while the picture was still being read.
    if (asLines) void readLines();
    await trace();
  }

  /** The lines' own worker, over the picture at the size its lines are read at. */
  function linesWorker(): Promise<TraceWorker> {
    linesTracer ??= (async () => {
      if (!picture) throw new Error("no picture");
      const sized = await planBitmap(picture);
      try {
        return await TraceWorker.open(sized, () => undefined);
      } finally {
        sized.close();
      }
    })();
    return linesTracer;
  }

  /** Reads the picture as a drawing, once: asked for when Drawn lines is chosen. */
  async function readLines(): Promise<void> {
    if (plan || planning || !picture) return;
    planning = true;
    problem = null;
    try {
      const read = await (await linesWorker()).plan();
      if (closed) return;
      plan = read;
      if (planUrl) URL.revokeObjectURL(planUrl);
      planUrl = URL.createObjectURL(new Blob([read.preview], { type: "image/svg+xml" }));
    } catch (error) {
      if (error instanceof TraceCancelled || closed) return;
      problem = `Tracing failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      planning = false;
    }
  }

  function pickInsertAs(next: InsertAs): void {
    insertAs = next;
    if (next === "lines") void readLines();
  }

  /** The image's pixels, no larger than the size it is traced at. */
  async function loadBitmap(): Promise<ImageBitmap> {
    const element = engine?.getSelectedElements().find((el) => el.id === imageId);
    const dataUrl = (element as { dataUrl?: string } | undefined)?.dataUrl;
    if (!element || !dataUrl) throw new Error("no picture");
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    picture = image;
    // An SVG with no intrinsic size reports 0; its box on the board stands in for it.
    const size = scaledToFit(
      image.naturalWidth || Math.abs(element.width),
      image.naturalHeight || Math.abs(element.height),
      TRACE_MAX_SIDE,
    );
    return sizedBitmap(image, {
      width: Math.max(1, Math.round(size.width)),
      height: Math.max(1, Math.round(size.height)),
    });
  }

  async function worker(): Promise<TraceWorker> {
    if (tracer) return tracer;
    if (!bitmap) throw new Error("no picture");
    opening ??= TraceWorker.open(bitmap, (step) => {
      if (status === "tracing") progress = overallProgress(step);
    });
    const pending = opening;
    try {
      const opened = await pending;
      // Cancelled while it was starting: this one is not wanted any more.
      if (opening !== pending) {
        opened.terminate();
        throw new TraceCancelled();
      }
      tracer = opened;
      return opened;
    } catch (error) {
      if (opening === pending) opening = null;
      throw error;
    }
  }

  async function trace(): Promise<void> {
    const ask = ++requested;
    status = "tracing";
    progress = { label: "Starting", value: 0 };
    problem = null;
    try {
      const traced = await (await worker()).render(traceConfig(preset, dials));
      if (traced === null || ask !== requested || closed) return;
      result = traced;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(new Blob([traced.svg], { type: "image/svg+xml" }));
      status = "ready";
    } catch (error) {
      if (error instanceof TraceCancelled || ask !== requested || closed) return;
      status = "failed";
      problem = `Tracing failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /** After a cancel or a failure: from the picture again if it was never read. */
  function retry(): Promise<void> {
    return bitmap ? trace() : start();
  }

  function retrace(after: number): void {
    clearTimeout(settle);
    settle = setTimeout(() => void trace(), after);
  }

  function pickPreset(next: TracePreset): void {
    preset = next;
    dials = { ...presetChoice(next).dials };
    retrace(0);
  }

  function moveDial(dial: keyof Dials, value: number): void {
    dials = { ...dials, [dial]: value };
    retrace(SETTLE_MS);
  }

  /** Stops the trace in progress. The worker goes with it; the next trace starts another. */
  function cancelTrace(): void {
    requested += 1;
    clearTimeout(settle);
    tracer?.terminate();
    tracer = null;
    opening = null;
    status = "cancelled";
  }

  async function insert(): Promise<void> {
    if (!canInsert || !engine) return;
    inserting = true;
    problem = null;
    try {
      const options = { keepOriginal, limits: VECTORIZE_LIMITS };
      let outcome;
      if (asOwn && own) {
        outcome = engine.vectorizeImage(imageId, { as: "own", shapes: own.shapes }, options);
      } else if (insertAs === "lines") {
        outcome = engine.vectorizeImage(
          imageId,
          { as: "lines", lines: await (await linesWorker()).lines() },
          options,
        );
      } else if (!tracer) {
        return;
      } else if (insertAs === "shapes") {
        outcome = engine.vectorizeImage(
          imageId,
          { as: "shapes", rings: await tracer.rings() },
          options,
        );
      } else {
        if (!result) return;
        outcome = engine.vectorizeImage(
          imageId,
          { as: "picture", dataUrl: svgDataUrl(result.svg) },
          options,
        );
      }
      if ("refused" in outcome) problem = refusalMessage(outcome.refused);
      else onClose();
    } catch (error) {
      problem = `Inserting failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      inserting = false;
    }
  }

  const shownUrl = $derived(asOwn ? ownUrl : asLines ? planUrl : previewUrl);

  const statusText = $derived.by(() => {
    if (asOwn && own) return ownLine(own.says);
    if (status === "loading") return "Reading the picture…";
    if (asLines) {
      if (planning) return `${LINES_WORDS.reading}…`;
      return plan ? linesLine(plan.stats) : "Nothing traced.";
    }
    if (status === "tracing") return `${progress.label}…`;
    if (status === "cancelled") return "Tracing cancelled.";
    if (status === "failed" || !result) return "Nothing traced.";
    return statsLine(result.stats, insertAs);
  });
</script>

<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vectorize-title">
  <div class="modal-card" tabindex="-1" bind:this={card}>
    <div class="modal-header">
      <h3 id="vectorize-title">Vectorize image</h3>
      <button type="button" class="close-btn" onclick={onClose} aria-label="Close dialog">
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path
            d="M3 3 L13 13 M13 3 L3 13"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>

    <div class="preview" aria-busy={busy}>
      {#if shownUrl}
        <img src={shownUrl} alt="Preview of the trace" />
      {/if}
      {#if asOwn}
        <!-- Nothing is traced for these. -->
      {:else if asLines && planning}
        <!-- Reading the lines is one pass with no stages to report: the bar only runs. -->
        <div class="working">
          <progress aria-label="Tracing progress"></progress>
        </div>
      {:else if asLines}
        <!-- Nothing to cancel or retry here: the lines are read, or the note says why not. -->
      {:else if status === "tracing" || status === "loading"}
        <div class="working">
          <progress max="1" value={progress.value} aria-label="Tracing progress"></progress>
          {#if status === "tracing"}
            <button type="button" class="small" onclick={cancelTrace}>Cancel trace</button>
          {/if}
        </div>
      {:else if status === "cancelled" || status === "failed"}
        <div class="working">
          <button type="button" class="small" onclick={() => void retry()}>Trace again</button>
        </div>
      {/if}
    </div>

    <p class="stats" role="status" aria-live="polite">{statusText}</p>
    {#if blocker && (noDials || status === "ready")}
      <p class="warning" role="alert">{blocker}</p>
    {/if}
    {#if notes.length > 0}
      <ul class="notes" aria-label="What is not kept">
        {#each notes as note (note)}
          <li>{note}</li>
        {/each}
      </ul>
    {/if}
    <!-- A trace that failed is nothing to somebody who is not asking for one. -->
    {#if problem && !(asOwn && status === "failed")}
      <p class="error" role="alert">{problem}</p>
    {/if}

    <div class="controls">
      <!-- The presets and the sliders set the traced regions; the other two have none. -->
      <div class="dials" class:off={noDials} inert={noDials}>
        <InspectorSegmented
          options={PRESETS.map((choice) => ({ label: choice.label, value: choice.preset }))}
          value={preset}
          ariaLabel="Preset"
          onPick={(value) => pickPreset(value as TracePreset)}
        />
      </div>
      {#if noDials}
        <p class="stats">{asOwn ? OWN_WORDS.noDials : LINES_WORDS.noDials}</p>
      {/if}

      {#each SLIDERS as slider (slider.dial)}
        {@const range = DIAL_RANGE[slider.dial]}
        {@const applies = !noDials && dialApplies(preset, slider.dial)}
        <label class="slider" class:off={!applies}>
          <span class="name">{slider.label}</span>
          <span class="end" aria-hidden="true">{slider.less}</span>
          <input
            type="range"
            min={range.min}
            max={range.max}
            step="1"
            value={dials[slider.dial]}
            disabled={!applies}
            aria-valuetext={applies ? `${dials[slider.dial]} of ${range.max}` : "Not used"}
            oninput={(event) => moveDial(slider.dial, event.currentTarget.valueAsNumber)}
          />
          <span class="end" aria-hidden="true">{slider.more}</span>
        </label>
      {/each}

      <fieldset>
        <legend>Insert as</legend>
        <!-- A line that wraps starts under the first choice, not under the name of them. -->
        <div class="choices">
          {#each insertAsOptions(own !== null) as option (option.value)}
            <label>
              <input
                type="radio"
                name="vectorize-as"
                value={option.value}
                checked={insertAs === option.value}
                onclick={() => (picked = true)}
                onchange={() => pickInsertAs(option.value)}
              />
              {option.label}
            </label>
          {/each}
        </div>
      </fieldset>

      <label class="check">
        <input type="checkbox" bind:checked={keepOriginal} />
        Keep the original image
      </label>
    </div>

    <div class="actions">
      <button type="button" class="btn-cancel" onclick={onClose}>Cancel</button>
      <button type="button" class="btn-primary" disabled={!canInsert} onclick={() => void insert()}>
        {inserting ? "Inserting…" : "Insert"}
      </button>
    </div>
  </div>
</div>

<style>
  /* The window every dialog of the board is drawn as (`DrawShortcutsDialog.svelte`). */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: center;
    background: var(--scrim);
  }

  .modal-card {
    box-sizing: border-box;
    width: min(30rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 2rem);
    overflow: auto;
    padding: 20px 24px 24px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-xl);
    background: var(--chrome);
    color: var(--ink);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--shadow-lg);
  }

  .modal-card:focus {
    outline: none;
  }

  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;
  }

  h3 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--fg-strong);
  }

  .close-btn {
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--track);
    color: var(--ink);
  }

  .close-btn:hover {
    background: var(--bg-hover);
  }

  .preview {
    position: relative;
    display: grid;
    /* Its one cell is the box and no taller, or a picture taller than it is cut off. */
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    height: 13rem;
    border-radius: var(--r-md);
    background: var(--track);
    overflow: hidden;
  }

  .preview img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  .working {
    position: absolute;
    inset: auto 0.75rem 0.75rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  progress {
    flex: 1;
    accent-color: var(--accent);
  }

  .stats,
  .warning,
  .error {
    margin: 8px 0 0;
    font-size: 12px;
    line-height: 1.5;
  }

  .stats {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .warning {
    color: var(--ink);
  }

  .notes {
    margin: 6px 0 0;
    padding-left: 18px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--muted);
  }

  /* Not used for this choice: the dials are still, and look it. */
  .dials.off {
    opacity: 0.5;
  }

  .error {
    color: var(--danger);
  }

  .controls {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 14px;
    font-size: 13px;
  }

  .slider {
    display: grid;
    grid-template-columns: 5.5rem auto 1fr auto;
    align-items: center;
    gap: 0.5rem;
  }

  .slider .name,
  legend {
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }

  .slider.off input {
    opacity: 0.5;
  }

  /* A slider is not a field: it has none of a field's edge and padding (`board.css` › `input`). */
  .slider input {
    width: 100%;
    height: 20px;
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    accent-color: var(--accent);
  }

  .end {
    font-size: 11px;
    color: var(--muted);
  }

  fieldset {
    display: flex;
    margin: 0;
    padding: 0;
    border: none;
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem 1rem;
    min-width: 0;
  }
  legend {
    float: left;
    flex: none;
    width: 5.5rem;
    padding: 0;
  }

  fieldset label,
  .check {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }

  fieldset input,
  .check input {
    margin: 0;
    accent-color: var(--fill);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 20px;
  }

  /* A quiet button; and the one filled one, which is what the dialog is for. */
  .actions button {
    height: 36px;
    padding: 0 16px;
    border: none;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .actions button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .actions .btn-primary {
    padding: 0 18px;
    background: var(--fill);
    color: #ffffff;
  }

  .actions .btn-primary:hover:not(:disabled) {
    background: var(--fill);
    filter: brightness(0.94);
  }

  /* Over the picture: a sheet of its own, so that it is read on any picture. */
  .small {
    flex: none;
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-full);
    background: var(--chrome);
    color: var(--ink);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .btn-primary:disabled,
  .small:disabled {
    cursor: not-allowed;
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    .close-btn,
    .small {
      height: 40px;
    }

    .close-btn {
      width: 40px;
    }

    .actions button {
      height: 44px;
    }

    fieldset label,
    .check {
      min-height: 40px;
    }

    .slider {
      min-height: 40px;
    }

    /* The three kinds of trace are the panel's own control (`InspectorSegmented.svelte`),
       which is a pointer's size: in this window a finger chooses among them. */
    .dials :global(button) {
      height: 40px;
    }
  }

  /*
    A phone: the picture is shorter, and the button that puts the drawing on the board stays
    at the foot of the sheet whatever is rolled above it.
  */
  :global(.draw-chrome.phone) .modal-card {
    padding: 16px 16px 0;
  }

  :global(.draw-chrome.phone) .preview {
    height: min(13rem, 24dvh);
  }

  :global(.draw-chrome.phone) .actions {
    position: sticky;
    bottom: 0;
    margin: 14px -16px 0;
    padding: 10px 16px 14px;
    border-top: 1px solid var(--line);
    background: var(--chrome);
  }
</style>
