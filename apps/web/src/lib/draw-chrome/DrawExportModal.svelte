<script lang="ts">
  import { onMount, untrack } from "svelte";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import { downloadBlob } from "./download.ts";
  import { takeFocus } from "./focusHandback.ts";
  import type { SlideElement } from "./presentation.ts";
  import { FILMS_WORDS } from "./filmsWords.ts";
  import { SCENE_SVG_WORDS, sceneChoiceGroups, sceneFileName, startingScene } from "./sceneSvg.ts";

  let {
    engine,
    darkInk = false,
    onPicturesRead,
    onClose,
  }: {
    engine: DrawEngine | null;
    /**
     * The canvas draws its ink for a dark sheet (`ink.ts`). The picture is then already
     * the dark one, the engine does not consult the switch, and the switch is not shown.
     */
    darkInk?: boolean;
    /**
     * Waits until no picture is still to be read for the lines it is drawn along
     * (`drawPlans.ts` › `PlanMaker.settled`), as the video export does.
     */
    onPicturesRead?: () => Promise<void> | undefined;
    onClose: () => void;
  } = $props();

  let transparent = $state(false);
  let scale = $state(2);
  /**
   * The dialog's "Dark mode" switch, and the oracle's `exportWithDarkMode`
   * (`ImageExportDialog.tsx@1118751f:249-262`).
   *
   * **Off to start**, as the oracle's is (`appState.ts@1118751f:72`): an export somebody has
   * not asked to be dark is the drawing as the board shows it, and the board's own theme says
   * nothing about what a saved file should look like. It is a per-export choice, not a
   * setting, which is why it is a switch here and not a preference in `theme.ts`.
   */
  let darkMode = $state(false);
  let exporting = $state(false);

  /**
   * Whether anything is selected, read from the engine's own snapshot.
   *
   * A function rather than an inline read so that the `$state` initialiser does not capture
   * the `engine` prop by value — which is the reading anyway, since the selection cannot
   * change while a modal is up, and which `svelte-check` warns about for exactly that
   * reason.
   */
  function hasSelection(): boolean {
    return (engine?.debugSnapshot().scene.selectedCount ?? 0) > 0;
  }

  /**
   * The dialog's "selection only" checkbox, and the oracle's `exportSelectionOnly`
   * (`ImageExportDialog.tsx@1118751f:227`).
   *
   * Starts on when something is selected, as the oracle's does
   * (`useState(hasSelection)`, `ImageExportDialog.tsx@1118751f:80`): a person who selected
   * something and then opened the export dialog is usually exporting that, and the oracle
   * takes that as the answer rather than making them tick a box to get it.
   */
  let selectionOnly = $state(hasSelection());

  /** The board's scenes, and the one that is written out. Read once: the board cannot
   *  change under a dialog. */
  function readScenes() {
    if (!engine) return [];
    const { elements = [] } = JSON.parse(engine.exportJson()) as { elements?: SlideElement[] };
    return sceneChoiceGroups(elements);
  }
  const groups = readScenes();
  const scenes = groups.flatMap((g) => g.choices);
  let sceneId = $state(
    startingScene(
      scenes,
      untrack(() => engine?.getSelectedElements() ?? []),
    ),
  );
  let making = $state(false);
  let sceneFailed = $state(false);

  async function handleExportScene(): Promise<void> {
    const scene = scenes.find((choice) => choice.frameId === sceneId);
    if (!engine || !scene || making) return;
    making = true;
    sceneFailed = false;
    try {
      // A picture still to be read would be scribbled in here and drawn along its lines on
      // the next machine.
      await onPicturesRead?.();
      const svg = engine.exportSceneSvg(scene.frameId, { transparent, darkMode });
      if (!svg) {
        sceneFailed = true;
        return;
      }
      downloadBlob(sceneFileName(scene.name), new Blob([svg], { type: "image/svg+xml" }));
      onClose();
    } catch {
      sceneFailed = true;
    } finally {
      making = false;
    }
  }

  let card: HTMLDivElement | undefined;

  /**
   * An open dialog takes the focus and hands it back on close — `takeFocus`, and why it
   * is two things and not one, in `focusHandback.ts`. Without the first, the board answers
   * every key pressed over this one and the tool that comes back is not what a person
   * asked for; without the second, closing leaves the focus on `<body>` and the board
   * unreachable until it is clicked.
   */
  onMount(() => takeFocus(card));

  async function handleExportPng(): Promise<void> {
    if (!engine) return;
    exporting = true;
    try {
      // The controls above, handed straight to the engine. The framing, the size, the
      // background and the choice of what to export are its arithmetic — see `ExportFrame`
      // and `ExportScope` in the engine, ported from `exportToCanvas`
      // (`scene/export.ts@1118751f:180-284`) and from `prepareElementsForExport`
      // (`data/index.ts@1118751f:48-96`). The checkbox says whether to narrow, never to
      // what: with nothing selected it is still the whole scene.
      const blob = await engine.exportPng({ scale, transparent, selectionOnly, darkMode });
      if (blob) downloadBlob("drawing.png", blob);
      onClose();
    } finally {
      exporting = false;
    }
  }

  function handleExportSvg(): void {
    if (!engine) return;
    // No margin here either. It used to be a `16` picked in this file, six pixels a side
    // wider than the PNG on the same drawing.
    //
    // **The two switches go to the vector path too**, which they did not until 4.5: the SVG
    // exporter always wrote its paper `<rect>` in the theme's colour, so "transparent
    // background" was a control that quietly did nothing for half this dialog's formats —
    // and a colour that is not the theme's, or a dark rendering, had no route at all. The
    // oracle's exportToSvg takes both (`export.ts@1118751f:296-305`, `:458-468`).
    const svg = engine.exportSvg({ selectionOnly, transparent, darkMode });
    if (svg) downloadBlob("drawing.svg", new Blob([svg], { type: "image/svg+xml" }));
    onClose();
  }

  function handleExportJson(): void {
    if (!engine) return;
    const json = engine.exportJson();
    if (json) downloadBlob("drawing.osidraw", new Blob([json], { type: "application/json" }));
    onClose();
  }
</script>

<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-title">
  <div class="modal-card pop-in" tabindex="-1" bind:this={card}>
    <div class="modal-header">
      <h3 id="export-title">Export Drawing</h3>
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

    <div class="options-section">
      <label class="option-row">
        <span>Transparent background</span>
        <input type="checkbox" bind:checked={transparent} />
      </label>
      <label class="option-row">
        <span>Selection only</span>
        <input type="checkbox" bind:checked={selectionOnly} />
      </label>
      {#if !darkInk}
        <label class="option-row">
          <span>Dark mode</span>
          <input type="checkbox" bind:checked={darkMode} />
        </label>
      {/if}
      <div class="option-row">
        <span>Export Scale</span>
        <div class="scale-chips">
          {#each [1, 2, 3] as s (s)}
            <button
              type="button"
              class="scale-chip"
              class:active={scale === s}
              onclick={() => (scale = s)}
            >
              {s}x
            </button>
          {/each}
        </div>
      </div>
    </div>

    <div class="actions-grid">
      <button
        type="button"
        class="action-card primary"
        onclick={handleExportPng}
        disabled={exporting}
      >
        <div class="card-icon">PNG</div>
        <div class="card-text">
          <strong>PNG Image</strong>
          <span>High-res raster ({scale}x resolution)</span>
        </div>
      </button>
      <button type="button" class="action-card" onclick={handleExportSvg}>
        <div class="card-icon svg-badge">SVG</div>
        <div class="card-text">
          <strong>SVG Vector</strong>
          <span>Scalable vector graphics for design tools</span>
        </div>
      </button>
      <button
        type="button"
        class="action-card"
        onclick={() => void handleExportScene()}
        disabled={scenes.length === 0 || making}
      >
        <div class="card-icon svg-badge">SVG</div>
        <div class="card-text">
          <strong>{SCENE_SVG_WORDS.title}</strong>
          <span>
            {scenes.length === 0
              ? SCENE_SVG_WORDS.noScene
              : making
                ? SCENE_SVG_WORDS.making
                : SCENE_SVG_WORDS.says}
          </span>
        </div>
      </button>
      {#if scenes.length > 0}
        <div class="scene-options">
          {#if scenes.length > 1}
            <label class="option-row">
              <span>{SCENE_SVG_WORDS.scene}</span>
              <select bind:value={sceneId}>
                {#if groups.some((g) => g.film)}{#each groups as group (group.film)}<optgroup
                      label={group.film ?? FILMS_WORDS.rest}
                      >{#each group.choices as choice (choice.frameId)}<option
                          value={choice.frameId}>{choice.label}</option
                        >{/each}</optgroup
                    >{/each}{:else}
                  {#each scenes as choice (choice.frameId)}
                    <option value={choice.frameId}>{choice.label}</option>
                  {/each}
                {/if}
              </select>
            </label>
          {/if}
          <p>{SCENE_SVG_WORDS.leaves}</p>
          {#if sceneFailed}
            <p class="failed" role="alert">{SCENE_SVG_WORDS.failed}</p>
          {/if}
        </div>
      {/if}
      <button type="button" class="action-card" onclick={handleExportJson}>
        <div class="card-icon json-badge">OSI</div>
        <div class="card-text">
          <strong>.osidraw File</strong>
          <span>Native JSON scene for backup & reload</span>
        </div>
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
    width: 480px;
    max-width: 92vw;
    /* Six rows and four cards are taller than a phone held upright. */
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

  /* The card is focused only so the dialog keeps the keys; a ring round the whole card
     would say the dialog is a control, which it is not (`VectorizeDialog.svelte`). */
  .modal-card:focus {
    outline: none;
  }

  .modal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-bottom: 14px;
  }

  .modal-header h3 {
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

  /* What the picture is made with: one list, a hairline between its rows. */
  .options-section {
    display: flex;
    flex-direction: column;
    margin-bottom: 16px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
  }

  .option-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    min-height: 40px;
    font-size: 13px;
    font-weight: 500;
  }

  .options-section > .option-row + .option-row {
    border-top: 1px solid var(--line);
  }

  .option-row input[type="checkbox"] {
    flex: none;
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--fill);
  }

  /* A choice of a few: a sunk track, and the chosen one tinted and edged in it
     (`InspectorSegmented.svelte`). */
  .scale-chips {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 10px;
    background: var(--track);
  }

  .scale-chip {
    min-width: 44px;
    height: 28px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--ink);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }

  .scale-chip:hover:not(.active) {
    background: var(--raised);
  }

  .scale-chip.active {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
    font-weight: 600;
  }

  .actions-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 8px;
  }

  /* What can be taken away: each a quiet row of its own, its kind on a badge. */
  .action-card {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 14px 10px 10px;
    border: none;
    border-radius: var(--r-md);
    background: var(--track);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }

  .action-card:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .action-card:disabled {
    cursor: not-allowed;
  }

  .scene-options {
    margin: -2px 4px 4px 68px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .scene-options p {
    margin: 0;
    font-size: 12px;
    line-height: 1.45;
    color: var(--muted);
  }

  .scene-options .failed {
    color: var(--danger);
  }

  .scene-options select {
    box-sizing: border-box;
    min-width: 0;
    max-width: 14rem;
    height: 32px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--chrome);
    color: var(--ink);
    font: inherit;
    font-size: 12px;
  }

  .card-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 1px solid var(--glass-ring);
    border-radius: 10px;
    background: var(--raised);
    color: var(--fg-strong);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
  }

  /* The one filled thing of the sheet: the picture most people came for. */
  .action-card.primary .card-icon {
    border-color: transparent;
    background: var(--fill);
    color: #ffffff;
  }

  .card-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .card-text strong {
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-strong);
  }

  .card-text span {
    margin-top: 2px;
    font-size: 12px;
    color: var(--muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .modal-card {
      animation: none;
    }
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    .close-btn {
      width: 40px;
      height: 40px;
    }

    .option-row {
      min-height: 44px;
    }

    .option-row input[type="checkbox"] {
      width: 20px;
      height: 20px;
    }

    .scale-chip,
    .scene-options select {
      height: 40px;
    }
  }

  :global(.draw-chrome.phone) .modal-card {
    padding: 16px 16px 20px;
  }
</style>
