<script lang="ts">
  /**
   * The style panel's rows, one group at a time.
   *
   * The phone's style strip opens them in a sheet under its row
   * (`DrawMobileActions.svelte`) and the tablet's compact column opens them in a popover
   * beside the column (`DrawTabletActions.svelte`). The rows themselves are the same
   * properties either way, so they live here: a property that behaves one way on a phone
   * and another on a tablet is a bug waiting for a tablet.
   *
   * The groups are the oracle's: the shape rows that travel together
   * (`CombinedShapeProperties`), the arrow's own, the typing's, and the selection's
   * actions (`CombinedExtraActions`) — `Actions.tsx@1118751f:226-588`.
   *
   * Two groups are ours, since the oracle animates nothing: `animate` and `scene`. They
   * are the desktop panel's own components (`AnimateRows.svelte` in its `simple` form,
   * `SceneRows.svelte`), mounted here and not written again.
   */
  import { untrack } from "svelte";
  import type { DrawElementStyle, SelectionStyle, StylePatch } from "@osionos/draw-engine/types";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import InspectorRow from "./InspectorRow.svelte";
  import { numberField, readNumber } from "./numberField.ts";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import InspectorIconChoice from "./InspectorIconChoice.svelte";
  import InspectorIconRow from "./InspectorIconRow.svelte";
  import FontSizeRow from "./FontSizeRow.svelte";
  import LetteringRows from "./LetteringRows.svelte";
  import AngleRow from "./AngleRow.svelte";
  import WidthRow from "./WidthRow.svelte";
  import PenRows from "./PenRows.svelte";
  import { DRAW_WORDS } from "./drawWords.ts";
  import AnimateRows from "./AnimateRows.svelte";
  import SceneRows from "./SceneRows.svelte";
  import TracingRows from "./TracingRows.svelte";
  import PieceRows from "./PieceRows.svelte";
  import ScenePlayRow from "./ScenePlayRow.svelte";
  import SceneLengthRow from "./SceneLengthRow.svelte";
  import SceneVoiceRow from "./SceneVoiceRow.svelte";
  import { voiceFor } from "../sound/voiceHost.ts";
  import { SOUND_WORDS } from "../sound/words.ts";
  import type { AnimateHost } from "./animateRows.ts";
  import {
    ARROW_TYPES,
    EDGES,
    FIGURE_KIND_OPTIONS,
    FIGURE_RATIO_RANGE,
    FIGURE_SIDES_RANGE,
    FILL_STYLES,
    SLOPPINESS,
    STROKE_STYLES,
    TEXT_ALIGNS,
    TEXT_WRAPS,
    VERTICAL_ALIGNS,
    roundnessFor,
    textWrap,
  } from "./inspector.ts";
  import type { ShapeActions } from "./shapeActions.ts";
  import { zOrderShortcut } from "./shortcuts.ts";
  import { ARROWHEAD_KINDS, ARROWHEAD_GLYPH, ARROWHEAD_LABEL } from "./menu.ts";

  /** The group of rows to draw. */
  type ActionSection =
    | "shape"
    | "pen"
    | "arrow"
    | "text"
    | "figure"
    | "opacity"
    | "actions"
    | "pieces"
    | "animate"
    | "scene";

  let {
    section,
    summary,
    can,
    engine,
    onApply,
    onPreview,
    run,
    animate,
    widthSlider = true,
    penOpen = false,
    onSmoothing,
    small = false,
  }: {
    section: ActionSection;
    /** A phone: the tracing picture has no strength slider there, and all its other rows. */
    small?: boolean;
    summary: SelectionStyle;
    /** Which properties apply, as the panel reads them. */
    can: ShapeActions;
    engine: DrawEngine | null;
    /** Applies a style to the selection, or to the next element with nothing selected. */
    onApply: (patch: StylePatch) => void;
    /** Shows a style without committing it — a slider in motion. */
    onPreview: (patch: StylePatch) => void;
    /** Runs an engine action and reads the panel back. */
    run: (action: (engine: DrawEngine) => void, playOn?: boolean) => void;
    /** The picking and the pose, for the `animate` group: the board's holder has them. */
    animate?: AnimateHost | undefined;
    /** Whether the Width row has its slider: a phone's sheet has no room for one. */
    widthSlider?: boolean;
    /** Whether the pen's own rows are open from the start, for someone sent to them. */
    penOpen?: boolean;
    /** Sets how much the strokes to come are smoothed, 0 to 1. */
    onSmoothing?: (smoothing: number) => void;
  } = $props();

  /** Whether the pen's own rows, folded under one line on a small screen, are open. */
  let more = $state(untrack(() => penOpen));

  const wrap = $derived(textWrap(summary));

  const arrowheadSides = $derived([
    { end: "start" as const, value: summary.startArrowhead },
    { end: "end" as const, value: summary.endArrowhead },
  ]);

  function setArrowhead(end: "start" | "end", kind: (typeof ARROWHEAD_KINDS)[number]): void {
    run((e) => e.setArrowheads({ [end]: kind }));
  }

  /** What the slider shows for a mixed selection: the next element's, as the oracle's does. */
  const opacity = $derived(summary.opacity ?? engine?.getNextStyle().opacity ?? 100);
  const opacityText = $derived(summary.opacity === null ? "mixed" : `${summary.opacity}%`);

  /** The drag of a slider previews and commits once, as the panel's own do. */
  let previewing = false;
  function commitOpacity(value: string): void {
    if (!previewing) return;
    previewing = false;
    onApply({ opacity: Number(value) });
  }

  const figureRatio = $derived(
    summary.figureRatio ?? (FIGURE_RATIO_RANGE.min + FIGURE_RATIO_RANGE.max) / 2,
  );
  const figureRatioText = $derived(
    summary.figureRatio === null ? "mixed" : summary.figureRatio.toFixed(2),
  );

  /** Same preview-then-commit-once shape as the opacity slider, for the ratio slider. */
  let previewingFigureRatio = false;
  function commitFigureRatio(value: string): void {
    if (!previewingFigureRatio) return;
    previewingFigureRatio = false;
    onApply({ figureRatio: Number(value) });
  }
</script>

{#if section === "shape"}
  {#if can.fill}
    <InspectorRow label="Fill style">
      <InspectorSegmented
        ariaLabel="Fill style"
        options={FILL_STYLES}
        value={summary.fillStyle}
        onPick={(v) => onApply({ fillStyle: v as DrawElementStyle["fillStyle"] })}
      />
    </InspectorRow>
  {/if}
  {#if can.strokeWidth}
    <WidthRow {summary} {onApply} {onPreview} slider={widthSlider} />
  {/if}
  {#if can.strokeStyle}
    <InspectorRow label="Stroke style">
      <InspectorSegmented
        ariaLabel="Stroke style"
        options={STROKE_STYLES}
        value={summary.strokeStyle}
        onPick={(v) => onApply({ strokeStyle: v as DrawElementStyle["strokeStyle"] })}
      />
    </InspectorRow>
  {/if}
  {#if can.sloppiness}
    <InspectorRow label="Sloppiness">
      <InspectorSegmented
        ariaLabel="Sloppiness"
        options={SLOPPINESS}
        value={summary.roughness}
        onPick={(v) => onApply({ roughness: Number(v) })}
      />
    </InspectorRow>
  {/if}
  {#if can.roundness}
    <InspectorRow label="Edges">
      <InspectorSegmented
        ariaLabel="Edges"
        options={EDGES}
        value={summary.edges}
        onPick={(v) => onApply({ roundness: roundnessFor(v === "round" ? "round" : "sharp") })}
      />
    </InspectorRow>
  {/if}
{:else if section === "pen"}
  {#if can.pressure || can.smoothing}
    <button type="button" class="more" aria-expanded={more} onclick={() => (more = !more)}>
      {DRAW_WORDS.more}
      <span class="chevron" class:open={more} aria-hidden="true">›</span>
    </button>
    {#if more}
      <PenRows {summary} {can} {onApply} {onSmoothing} />
    {/if}
  {/if}
{:else if section === "arrow"}
  {#if can.arrowType}
    <InspectorRow label="Arrow type">
      <InspectorIconChoice
        ariaLabel="Arrow type"
        options={ARROW_TYPES}
        value={summary.arrowType}
        onPick={(v) => run((e) => e.setArrowType(v))}
      />
    </InspectorRow>
  {/if}
  {#if can.arrowheads}
    <InspectorRow label="Arrowheads">
      <div class="arrowheads">
        {#each arrowheadSides as side (side.end)}
          <div
            class="heads"
            role="radiogroup"
            aria-label={`${side.end === "start" ? "Start" : "End"} arrowhead`}
          >
            {#each ARROWHEAD_KINDS as kind (kind)}
              <button
                type="button"
                role="radio"
                class:on={side.value === kind}
                aria-checked={side.value === kind}
                aria-label={`${side.end === "start" ? "Start" : "End"} ${ARROWHEAD_LABEL[kind]}`}
                title={ARROWHEAD_LABEL[kind]}
                onclick={() => setArrowhead(side.end, kind)}
              >
                <span class:flip={side.end === "start"}>{ARROWHEAD_GLYPH[kind]}</span>
              </button>
            {/each}
          </div>
        {/each}
      </div>
    </InspectorRow>
  {/if}
{:else if section === "text"}
  {#if can.text}
    <FontSizeRow {summary} {run} />
    <LetteringRows {summary} {onApply} {onPreview} />
  {/if}
  {#if can.textAlign}
    <InspectorRow label="Text align">
      <InspectorIconChoice
        ariaLabel="Text alignment"
        options={TEXT_ALIGNS}
        value={summary.textAlign}
        onPick={(v) => run((e) => e.setTextAlign(v))}
      />
    </InspectorRow>
  {/if}
  {#if can.verticalAlign}
    <InspectorRow label="Vertical align">
      <InspectorIconChoice
        ariaLabel="Vertical text alignment"
        options={VERTICAL_ALIGNS}
        value={summary.verticalAlign}
        onPick={(v) => run((e) => e.setVerticalAlign(v))}
      />
    </InspectorRow>
  {/if}
  {#if can.wrap}
    <InspectorRow label="Text wrap">
      <InspectorSegmented
        ariaLabel="Text wrap"
        options={TEXT_WRAPS}
        value={wrap}
        onPick={(v) => run((e) => e.setTextWrap(v === "wrap"))}
      />
    </InspectorRow>
  {/if}
{:else if section === "figure"}
  {#if can.figureKind}
    <InspectorRow label="Shape">
      <InspectorIconChoice
        ariaLabel="Shape"
        options={FIGURE_KIND_OPTIONS}
        value={summary.figureKind}
        onPick={(v) => onApply({ figureKind: v })}
      />
    </InspectorRow>
  {/if}
  {#if can.figureSides}
    <InspectorRow label="Sides">
      <input
        type="text"
        use:numberField={{ ...FIGURE_SIDES_RANGE, step: 1, shown: summary.figureSides ?? "" }}
        aria-label="Sides"
        placeholder="mixed"
        value={summary.figureSides ?? ""}
        onchange={(event) => {
          const sides = readNumber(event.currentTarget.value);
          if (sides !== null) onApply({ figureSides: sides });
        }}
      />
    </InspectorRow>
  {/if}
  {#if can.figureRatio}
    <InspectorRow label={`Ratio — ${figureRatioText}`}>
      <input
        type="range"
        min={FIGURE_RATIO_RANGE.min}
        max={FIGURE_RATIO_RANGE.max}
        step={FIGURE_RATIO_RANGE.step}
        value={figureRatio}
        aria-label="Ratio"
        aria-valuetext={figureRatioText}
        oninput={(event) => {
          previewingFigureRatio = true;
          onPreview({ figureRatio: Number(event.currentTarget.value) });
        }}
        onchange={(event) => commitFigureRatio(event.currentTarget.value)}
        onpointerup={(event) => commitFigureRatio(event.currentTarget.value)}
      />
    </InspectorRow>
  {/if}
{:else if section === "opacity"}
  <InspectorRow label={`Opacity — ${opacityText}`}>
    <input
      type="range"
      min={0}
      max={100}
      step={10}
      value={opacity}
      aria-label="Opacity"
      aria-valuetext={opacityText}
      oninput={(event) => {
        previewing = true;
        onPreview({ opacity: Number(event.currentTarget.value) });
      }}
      onchange={(event) => commitOpacity(event.currentTarget.value)}
      onpointerup={(event) => commitOpacity(event.currentTarget.value)}
    />
  </InspectorRow>
  <!-- Its strength, under the pen's own Opacity and never it. Show and Hide are a button
       of the column (`TracingToggle.svelte`). -->
  {#if can.tracing}
    <TracingRows place="draw" tracing={summary.tracing} {run} toggle={false} strength={!small} />
  {/if}
{:else if section === "actions"}
  {#if summary.angle !== null}
    <AngleRow angle={summary.angle} {run} />
  {/if}
  {#if can.layers}
    <InspectorRow label="Layers">
      <InspectorIconRow
        buttons={[
          {
            label: `Send to back (${zOrderShortcut("back")})`,
            icon: "sendToBack",
            onPick: () => run((e) => e.reorderSelection("back")),
          },
          {
            label: `Send backward (${zOrderShortcut("backward")})`,
            icon: "backward",
            onPick: () => run((e) => e.reorderSelection("backward")),
          },
          {
            label: `Bring forward (${zOrderShortcut("forward")})`,
            icon: "forward",
            onPick: () => run((e) => e.reorderSelection("forward")),
          },
          {
            label: `Bring to front (${zOrderShortcut("front")})`,
            icon: "bringToFront",
            onPick: () => run((e) => e.reorderSelection("front")),
          },
        ]}
      />
    </InspectorRow>
  {/if}
  {#if can.mirror}
    <InspectorRow label="Mirror">
      <InspectorIconRow
        buttons={[
          {
            label: "Flip horizontally",
            icon: "flipHorizontal",
            onPick: () => run((e) => e.flipSelection("horizontal")),
          },
          {
            label: "Flip vertically",
            icon: "flipVertical",
            onPick: () => run((e) => e.flipSelection("vertical")),
          },
        ]}
      />
    </InspectorRow>
  {/if}
  {#if can.group}
    <InspectorRow label="Group">
      <InspectorIconRow
        buttons={[
          {
            label: "Group selection",
            icon: "group",
            onPick: () => run((e) => e.groupSelection()),
          },
          {
            label: "Ungroup selection",
            icon: "ungroup",
            onPick: () => run((e) => e.ungroupSelection()),
          },
        ]}
      />
    </InspectorRow>
  {/if}
  {#if can.align}
    <InspectorRow label="Align">
      <InspectorIconRow
        buttons={[
          {
            label: "Align left",
            icon: "alignLeft",
            onPick: () => run((e) => e.alignSelection("left")),
          },
          {
            label: "Align horizontal centres",
            icon: "alignCenterX",
            onPick: () => run((e) => e.alignSelection("centerX")),
          },
          {
            label: "Align right",
            icon: "alignRight",
            onPick: () => run((e) => e.alignSelection("right")),
          },
          {
            label: "Align top",
            icon: "alignTop",
            onPick: () => run((e) => e.alignSelection("top")),
          },
          {
            label: "Align vertical centres",
            icon: "alignCenterY",
            onPick: () => run((e) => e.alignSelection("centerY")),
          },
          {
            label: "Align bottom",
            icon: "alignBottom",
            onPick: () => run((e) => e.alignSelection("bottom")),
          },
        ]}
      />
    </InspectorRow>
  {/if}
  {#if can.distribute}
    <InspectorRow label="Distribute">
      <InspectorIconRow
        buttons={[
          {
            label: "Distribute horizontally",
            icon: "distributeX",
            onPick: () => run((e) => e.distributeSelection("x")),
          },
          {
            label: "Distribute vertically",
            icon: "distributeY",
            onPick: () => run((e) => e.distributeSelection("y")),
          },
        ]}
      />
    </InspectorRow>
  {/if}
{:else if section === "pieces"}
  <!-- Its two buttons are of the column (`PieceButton.svelte`): the pause alone is here. -->
  {#if can.piecePause}
    <PieceRows place="draw" pieces={summary.pieces} {run} buttons={false} />
  {/if}
{:else if section === "animate"}
  <!--
    Ours: the desktop's Animate rows in their simplest form. Where a joint goes, what a
    thing is pinned to and where an act points are a tap on the board, which whoever holds
    the board hears (`animate`); without one, those buttons ask nobody.
  -->
  {#if can.animate && summary.enter}
    <!-- The scene it is in, played or looked at a moment at a time: the desktop's row. -->
    {#if animate?.play?.scene}
      <ScenePlayRow
        frameId={animate.play.scene.frameId}
        lengthMs={animate.play.scene.lengthMs}
        playing={animate.play.playing}
        at={animate.play.at}
        onPlay={animate.play.onPlay}
        onScrub={animate.play.onScrub}
      />
    {/if}
    <!-- Which piece of its scene it is in, and the pause before it. -->
    {#if can.pieceOf}
      <PieceRows place="selection" pieces={summary.pieces} {run} />
    {/if}
    <AnimateRows
      simple
      enter={summary.enter}
      wholeGroup={can.motionTogether}
      several={summary.count > 1}
      {run}
      picking={animate?.picking ?? null}
      onPick={(request) => animate?.onPick(request)}
      shownAct={animate?.shownAct ?? null}
      onPreviewAct={(index, draft) => animate?.onPreviewAct(index, draft)}
      preview={animate?.preview ?? null}
    />
  {/if}
{:else if section === "scene"}
  {#if can.scene && summary.scene}
    {#if animate?.play?.scene}
      <ScenePlayRow
        frameId={animate.play.scene.frameId}
        lengthMs={animate.play.scene.lengthMs}
        playing={animate.play.playing}
        at={animate.play.at}
        onPlay={animate.play.onPlay}
        onScrub={animate.play.onScrub}
        turned={animate.play.turned}
        onTurn={animate.play.onTurn}
      />
    {/if}
    <SceneLengthRow scene={summary.scene} {run} />
    <!-- Its voice: the desktop's row, for the one scene selected. -->
    {#if animate?.voice && summary.scene.frameId}
      <InspectorRow label={SOUND_WORDS.title}>
        <SceneVoiceRow
          frameId={summary.scene.frameId}
          voice={voiceFor(animate.voice.voices, summary.scene.frameId)}
          host={animate.voice}
        />
      </InspectorRow>
    {/if}
    <SceneRows scene={summary.scene} {run} />
    {#if summary.scene.frameId}
      <PieceRows place="scene" pieces={summary.pieces} {run} />
      <TracingRows place="scene" tracing={summary.tracing} {run} strength={!small} />
    {/if}
  {/if}
{/if}

<style>
  .arrowheads {
    display: grid;
    gap: 4px;
  }

  .heads {
    display: flex;
    gap: 2px;
    padding: 2px;
    background: var(--bg);
    border-radius: 8px;
  }

  .heads button {
    flex: 1 1 22px;
    min-width: 22px;
    height: 26px;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--fg-strong);
    font-size: 13px;
    line-height: 1;
  }

  .heads button.on {
    background: var(--fill);
    color: #ffffff;
  }

  .flip {
    display: inline-block;
    transform: scaleX(-1);
  }

  input[type="range"] {
    width: 100%;
    accent-color: var(--accent);
  }

  .more {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 32px;
    margin-bottom: 8px;
    color: var(--fg-strong);
    font-size: 12px;
    font-weight: 600;
  }

  .chevron {
    color: var(--muted);
    transition: transform 0.12s;
  }

  .chevron.open {
    transform: rotate(90deg);
  }
</style>
