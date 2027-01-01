<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type {
    ActPatch,
    AnimationDraft,
    DrawOrder,
    EnterFacts,
    EnterKind,
    EnterSpeed,
    MotionAmount,
    MotionKind,
    WipeFrom,
  } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import { numberField } from "./numberField.ts";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import ChoiceRow from "./ChoiceRow.svelte";
  import PreviewLine from "./PreviewLine.svelte";
  import { ANIMATE_WORDS as WORDS } from "./animateWords.ts";
  import { VIDEO_WORDS } from "../video/words.ts";
  import {
    ANIMATE_COLUMNS,
    DRAW_ORDER_COLUMNS,
    DRAW_ORDER_OPTIONS,
    ENTER_FROM_COLUMNS,
    ENTER_FROM_OPTIONS,
    ENTER_KIND_OPTIONS,
    ENTER_SPEED_OPTIONS,
    ENTER_START_OPTIONS,
    MOTION_AMOUNT_OPTIONS,
    MOTION_KIND_OPTIONS,
    MOTION_PACE_OPTIONS,
    STAYS_OPTIONS,
    STAY_RANGE,
    drawsInOrder,
    entersFrom,
    enterStart,
    motionChoice,
    pictureSays,
    readStay,
    staySeconds,
    staysChoice,
    staysFor,
    type MotionChoice,
  } from "./inspector.ts";
  import {
    ACTS_EVERY_RANGE,
    ACT_AFTER_RANGE,
    ACT_OVER_RANGE,
    ACT_SEEN_OPTIONS,
    ACT_SIZE_RANGE,
    ACT_TURN_RANGE,
    ACT_TURN_SLIDER,
    ALSO_KIND_OPTIONS,
    BENDS_OPTIONS,
    OTHER_BEAT,
    TRAIL_OPTIONS,
    actRow,
    actSeen,
    actSummary,
    alsoMoves,
    bendsRow,
    bendsStiff,
    canAddAct,
    canAddMotion,
    everyDefault,
    jointHint,
    jointSays,
    limbNote,
    motionHasAmount,
    motionRowNames,
    motionRows,
    putInScene,
    readMove,
    readNumber,
    readSeconds,
    readSize,
    saysGoingNowhere,
    sceneNote,
    sceneToPlay,
    seconds,
    shownMove,
    shownTurn,
    sizePercent,
    sliderTurn,
    trailChoice,
    type Bends,
    type MotionRow,
    type NumberRange,
  } from "./animateRows.ts";
  import { applyPreset, presetGroups, type AnimatePreset } from "./animatePresets.ts";
  import { NO_PREVIEW, type Choice, type PreviewGroup } from "./animatePreview.ts";
  import type { PreviewHost } from "./previewHost.ts";
  import { PREVIEW_WORDS } from "./previewWords.ts";
  import { rootOf } from "./shadowRoot.ts";
  import { pickHoldsPose, samePick, type PickRequest, type Picking } from "./canvasPick.ts";

  /**
   * The rows of the Animate section: how the selection enters and how long it stays, its
   * joint and what it is pinned to, every way it keeps moving, and what it does once
   * (`docs/reference/playback.md`, `motion.md`, `rig.md` › "The panel").
   *
   * Ours — the oracle animates nothing. Every value shown is the engine's
   * (`selectionStyle().enter`), every row writes through the engine as one step and is
   * read back, and nothing here works out where anything is: a place on the board is
   * asked for through `onPick` and answered by the click itself (`canvasPick.ts`), and a
   * pose is the engine's to show (`onPreviewAct`). What a row says and what a field reads
   * are `animateRows.ts`'s, where they are tested.
   *
   * It is its own component so that a phone's sheet and a tablet's popover can mount the
   * same rows; its styles are its own, since a component's do not reach a child.
   *
   * `simple` is how those two mount it (`ShapeActionRows.svelte`,
   * `docs/reference/mobile.md` › "Animate and Scene"): the same rows writing the same
   * fields, fewer of them — the first motion without "+ It also…", and of an act only
   * when, how long it takes, the turn, the pointing, where it goes and Remove. (How long
   * came with where it goes: a thing sent across a scene in the 0.4 s an act takes when
   * nobody says is not a walk.) What `simple` does not show it does not touch: a second
   * motion, a size or a bounce set on a wider screen stay as they are.
   */
  let {
    enter,
    wholeGroup,
    several = false,
    run,
    picking = null,
    onPick = () => {},
    shownAct = null,
    onPreviewAct = () => {},
    preview = null,
    playingScene = false,
    onPlayScene,
    simple = false,
  }: {
    /** The selection's entrance, motions, joint and acts, as the engine has them. */
    enter: EnterFacts;
    /** Whether the selection is one whole group: only then can it move as one. */
    wholeGroup: boolean;
    /** Whether more than one thing is selected: what a leg's preset is not meant for. */
    several?: boolean;
    /**
     * Runs an engine action and reads the panel back. `playOn` for what a motion's row
     * writes: a scene being played from here goes on playing, with the change in it
     * (`scenePlayer.ts` › `aside`). Anything else ends that show, as it always did.
     */
    run: (action: (engine: DrawEngine) => void, playOn?: boolean) => void;
    /** What the next click on the board is for, while a button here has asked for one. */
    picking?: Picking | null;
    /** A button asks for a click on the board — or, pressed again, lets it go. */
    onPick?: (request: PickRequest) => void;
    /** The act whose pose the board is showing. */
    shownAct?: number | null;
    /**
     * Shows the selection as it is when act `index` is done, `null` to put the picture
     * back. `draft` is shown in place of what the act says and written nowhere.
     */
    onPreviewAct?: (index: number | null, draft?: ActPatch) => void;
    /** Shows a choice on the drawing, tried or kept. Without one, a pick only writes. */
    preview?: PreviewHost | null;
    /** Whether the scene is being played from here: the button stops it. */
    playingScene?: boolean;
    /** Plays one scene where it is, from its start. Unset where nothing can play it. */
    onPlayScene?: ((frameId: string) => void) | undefined;
    /** A phone's sheet or a tablet's popover: fewer rows, and a finger for a pointer. */
    simple?: boolean;
  } = $props();

  /**
   * Leaving the rows ends the pose they were showing — a sheet shut, another tab — unless
   * that act is being pointed or moved: a phone's sheet shuts for the tap, and the pose it
   * shuts on is the one being set.
   */
  onDestroy(() => letGo());

  /** The panel's buttons never take the focus from a press: the keys stay the board's. */
  function hold(event: MouseEvent): void {
    event.preventDefault();
  }

  const PRESET_GROUPS = presetGroups();

  /** M goes to the two rows (`filmKeys.ts`). Not printed where there is a finger. */
  const keyHint = $derived(simple ? undefined : "M");

  const note = $derived(sceneNote(enter.scene));
  const limbs = $derived(limbNote(enter.motions, several));
  const playable = $derived(sceneToPlay(enter.scene));
  /** What is said under Enter of a picture that is drawn in. */
  const pictureHint = $derived(pictureSays(enter.kind, enter.picture));

  // --- Seen on the drawing ----------------------------------------------------------------

  /** One row of choices that are shown on the drawing before one is kept. */
  interface Way {
    /** Which line speaks of it, and which half of the thing it is about. */
    group: PreviewGroup;
    id: string;
    ariaLabel: string;
    options: ReadonlyArray<{ label: string; value: string | number }>;
    columns?: number;
    value: string | number | null;
    /** What the engine shows for a choice of it. */
    draft: (value: string | number) => AnimationDraft;
    write: (engine: DrawEngine, value: string | number) => void;
  }

  const shown = $derived(preview?.state ?? NO_PREVIEW);
  let rows: HTMLDivElement | undefined = $state();
  /** The mouse is on the line over the rows: a still picture waits for its "Show it". */
  let overLine = false;

  const lessMotion = $derived(preview?.lessMotion() ?? false);
  const finger = typeof window !== "undefined" && window.matchMedia("(hover: none)").matches;

  function choiceOf(way: Way, value: string | number): Choice {
    const name = way.options.find((option) => option.value === value)?.label ?? "";
    const { group, id: row } = way;
    return { group, row, value, name, draft: way.draft(value), same: way.value === value };
  }

  /**
   * A choice of a row, taken. The row can go with it — "+ It also…" is a motion's own row
   * once it has one — and the focus that was in it goes to the row now in its place.
   */
  async function keepWay(way: Way, value: string | number): Promise<void> {
    const held = (rootOf(rows).activeElement as Element | null)?.closest("[data-row]");
    keep(choiceOf(way, value), (e) => way.write(e, value), way.group === "move");
    await tick();
    if (!held || held.isConnected) return;
    rows?.querySelector<HTMLElement>(`[data-row="${way.id}"] [tabindex="0"]`)?.focus();
  }

  /** A pick is one step, and is seen on the drawing (`playOn`: `moves`, below). */
  function keep(choice: Choice, write: (engine: DrawEngine) => void, playOn: boolean): void {
    if (preview) preview.onKeep(choice, write, playOn);
    else run(write, playOn);
  }

  function keepPreset(preset: AnimatePreset): void {
    const choice: Choice = {
      group: "enter",
      row: "preset",
      value: preset.id,
      name: WORDS.presets.choices[preset.id],
      draft: { move: {}, acts: true },
      same: false,
    };
    keep(choice, (e) => applyPreset(e, preset), false);
  }

  function leaveTrying(by: "mouse" | "keys"): void {
    if (by === "keys" || !overLine) preview?.onLeave();
  }

  function onLineOver(over: boolean): void {
    overLine = over;
    if (!over && shown.trying?.by === "mouse") preview?.onLeave();
  }

  function onLineAway(to: EventTarget | null): void {
    if (to instanceof Element && to.closest("[data-preview-line], [data-row]")) return;
    if (shown.trying?.by === "keys") preview?.onLeave();
  }

  /**
   * What a button of the line does, and then the focus: a button that was pressed from
   * the keyboard goes with what it did, and the row it spoke of takes the keys back.
   */
  async function fromTheLine(act: () => void): Promise<void> {
    const spokeOf = shown.trying?.choice ?? shown.kept?.choice;
    const held = (rootOf(rows).activeElement as Element | null)?.closest("[data-preview-line]");
    act();
    await tick();
    if (!held || !spokeOf) return;
    const row = rows?.querySelector(`[data-row="${spokeOf.row}"]`);
    const tried = shown.trying ? row?.querySelector<HTMLElement>(".tried") : null;
    (tried ?? row?.querySelector<HTMLElement>('[tabindex="0"]'))?.focus();
  }

  /** Said once the arrow keys have rested: a name at every step would talk over the next. */
  const SAY_AFTER_MS = 500;
  let said = $state("");
  $effect(() => {
    const trying = shown.trying;
    if (trying?.by !== "keys") {
      said = "";
      return;
    }
    const timer = setTimeout(() => (said = PREVIEW_WORDS.said(trying.choice.name)), SAY_AFTER_MS);
    return () => clearTimeout(timer);
  });

  const enterWay = $derived<Way>({
    group: "enter",
    id: "enter",
    ariaLabel: WORDS.enter.aria,
    options: ENTER_KIND_OPTIONS,
    columns: ANIMATE_COLUMNS,
    value: enter.kind,
    draft: (v) => ({ enter: { kind: v as EnterKind } }),
    write: (e, v) => e.setEntrance({ kind: v as EnterKind }),
  });
  const fromWay = $derived<Way>({
    group: "enter",
    id: "from",
    ariaLabel: WORDS.from.aria,
    options: ENTER_FROM_OPTIONS,
    columns: ENTER_FROM_COLUMNS,
    value: enter.from,
    draft: (v) => ({ enter: { from: v as WipeFrom } }),
    write: (e, v) => e.setEntrance({ from: v as WipeFrom }),
  });
  const orderWay = $derived<Way>({
    group: "enter",
    id: "order",
    ariaLabel: WORDS.order.aria,
    options: DRAW_ORDER_OPTIONS,
    columns: DRAW_ORDER_COLUMNS,
    value: enter.order,
    draft: (v) => ({ enter: { order: v as DrawOrder } }),
    write: (e, v) => e.setEntrance({ order: v as DrawOrder }),
  });
  const speedWay = $derived<Way>({
    group: "enter",
    id: "speed",
    ariaLabel: WORDS.speed.aria,
    options: ENTER_SPEED_OPTIONS,
    value: enter.speed,
    draft: (v) => ({ enter: { speed: v as EnterSpeed } }),
    write: (e, v) => e.setEntrance({ speed: v as EnterSpeed }),
  });

  /** The kinds of motion `index` — or, with none, of everything selected. */
  function kindsWay(
    ariaLabel: string,
    index: number | null,
    value: MotionChoice | null,
    options: Way["options"],
    write: Way["write"],
  ): Way {
    return {
      group: "move",
      id: `move-${index ?? 0}`,
      ariaLabel,
      options,
      columns: ANIMATE_COLUMNS,
      value,
      draft: (v) => ({
        move: {
          ...(index !== null && { index }),
          kind: v === "still" ? null : (v as MotionKind),
        },
      }),
      write,
    };
  }

  /** The pace or the amount of motion `index`, which is a `kind`. */
  function tuningWay(
    what: "speed" | "amount",
    ariaLabel: string,
    index: number,
    kind: MotionKind,
    value: EnterSpeed | MotionAmount | null,
  ): Way {
    return {
      group: "move",
      id: `${what}-${index}`,
      ariaLabel,
      options: what === "speed" ? MOTION_PACE_OPTIONS : MOTION_AMOUNT_OPTIONS,
      value,
      draft: (v) => ({ move: { index, kind, [what]: v } }),
      write: (e, v) => writeTuning(e, index, kind, { [what]: v }),
    };
  }

  // --- Moves ------------------------------------------------------------------------------

  const motions = $derived(motionRows(enter));
  /** "+ It also…" is open: a row of kinds with none pressed, until one is picked. */
  let adding = $state(false);
  const mayAdd = $derived(canAddMotion(motions));
  $effect(() => {
    if (!mayAdd) adding = false;
  });

  /** What one press of a motion's rows changes: one thing, the rest left as it is. */
  interface Tuning {
    speed?: EnterSpeed;
    amount?: MotionAmount;
    together?: boolean;
    offset?: number;
    stiff?: boolean;
    going?: boolean;
  }

  /** One thing about motion `row`, the rest left as it is: the engine takes the kind again. */
  function tune(row: MotionRow, patch: Tuning): void {
    tuneAt(row.index, row.kind, patch);
  }

  function tuneAt(index: number, kind: MotionKind, patch: Tuning): void {
    moves((e) => writeTuning(e, index, kind, patch));
  }

  function writeTuning(e: DrawEngine, index: number, kind: MotionKind, patch: Tuning): void {
    e.setMotionAt(
      index,
      kind,
      patch.speed ?? null,
      patch.amount ?? null,
      patch.together ?? null,
      patch.offset ?? null,
      patch.stiff ?? null,
      patch.going ?? null,
    );
  }

  /**
   * What a motion's row writes. A scene being played from here plays on, with the change
   * in it: how a thing keeps moving is only ever seen in a show, and a pick that ended
   * the show left nothing to see the pick by.
   */
  function moves(action: (engine: DrawEngine) => void): void {
    run(action, true);
  }

  /** The first row's pick. Still is no motion at all: every one of them goes. */
  function writeFirst(e: DrawEngine, choice: MotionChoice): void {
    if (choice === "still") e.setMotion(null);
    else e.setMotionAt(0, choice);
  }

  /**
   * A selection that does not all move alike has one row, and a pick in it says what all
   * of it does now. Its pace, amount, bend, as-one and only-while-going are the first
   * motion's, where the kind is shared, and are set on that one alone.
   */
  function tuneShared(patch: Tuning): void {
    if (enter.motion !== null) tuneAt(0, enter.motion, patch);
  }

  // --- Acts -------------------------------------------------------------------------------

  const acts = $derived(enter.acts);
  const canReach = $derived(
    enter.joint !== null && enter.joint !== "mixed" && enter.joint.canReach,
  );
  /** The act whose rows are open. One at a time: eight acts unfolded are eight screens. */
  let openAct = $state<number | null>(0);
  /** The pointer is over the list: the focus leaving does not take the pose away. */
  let overActs = false;
  let actList = $state<HTMLElement>();

  function showAct(index: number): void {
    if (shownAct !== index) onPreviewAct(index);
  }

  /** The pose is let go, unless that act's own picking is under way: it is what is set. */
  function letGo(): void {
    if (shownAct === null || pickHoldsPose(picking, shownAct)) return;
    onPreviewAct(null);
  }

  function onActsFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (overActs || (next instanceof Node && actList?.contains(next))) return;
    letGo();
  }

  /**
   * Writes one thing of act `index`. The engine puts the list in order again and says
   * where the act is now: the open rows, the pose and — when `field` held it — the focus
   * go there with it.
   */
  function writeAct(index: number, patch: ActPatch, field?: HTMLElement): void {
    const answer = { at: null as number | null };
    const focused = field !== undefined && document.activeElement === field;
    run((e) => {
      answer.at = e.setAct(index, patch);
      // Any edit ends the pose; it is shown again, as the act now is.
      if (answer.at !== null && shownAct !== null) onPreviewAct(answer.at);
    });
    const moved = answer.at;
    if (moved === null || moved === index) return;
    if (openAct === index) openAct = moved;
    const name = field?.dataset.field;
    if (name === undefined) return;
    // After the browser has finished moving the focus on its own account: a Tab out of
    // the field goes for the next one of rows that are no longer there, and lands nowhere.
    setTimeout(() => {
      const lost = document.activeElement === null || document.activeElement === document.body;
      if (!focused && !lost) return;
      actList?.querySelector<HTMLElement>(`[data-act="${moved}"] [data-field="${name}"]`)?.focus();
    });
  }

  /**
   * What was typed into a number field: written when it reads as one, and the field then
   * shows what the engine holds — which, held in range, may be what it showed before.
   */
  function typed(
    event: Event & { currentTarget: HTMLInputElement },
    read: (typed: string) => number | null,
    write: (value: number, field: HTMLInputElement) => void,
  ): void {
    const field = event.currentTarget;
    const value = read(field.value);
    if (value !== null) write(value, field);
  }

  /** A value being tried: shown on the board, written nowhere. */
  function draft(index: number, value: number | null, patch: (value: number) => ActPatch): void {
    if (value !== null) onPreviewAct(index, patch(value));
  }

  /** The Turn slider has moved since it last wrote: its release writes once. */
  let turning = false;

  function commitTurn(index: number, value: string): void {
    if (!turning) return;
    turning = false;
    writeAct(index, { turn: Number(value) });
  }

  /**
   * Runs `act`, a button's, and then says where the focus goes — when the button had it.
   * Nothing goes away under the focus: from the keyboard, the next key is pressed where
   * the last one was. Pressed with the mouse, these buttons never take it.
   */
  async function fromTheKeys(act: () => void, next: () => HTMLElement | null): Promise<void> {
    const held = rows?.contains(rootOf(rows).activeElement) === true;
    act();
    await tick();
    if (held) next()?.focus();
  }

  const inRows = (selector: string): HTMLElement | null =>
    rows?.querySelector<HTMLElement>(selector) ?? null;

  /** To the first field of the act that was added. */
  function addAct(): void {
    void fromTheKeys(
      () =>
        run((e) => {
          const index = e.addAct();
          if (index !== null) openAct = index;
        }),
      () => inRows(`[data-act="${openAct}"] [data-field="at"]`),
    );
  }

  /** To the act that is now where it was, the last one when it was the last, or "+ Add". */
  function removeAct(index: number): void {
    void fromTheKeys(
      () => {
        run((e) => {
          e.removeAct(index);
          onPreviewAct(null);
        });
        if (openAct === index) openAct = null;
        else if (openAct !== null && openAct > index) openAct -= 1;
      },
      () =>
        inRows(`[data-act="${index}"] .head`) ??
        inRows(`[data-act="${index - 1}"] .head`) ??
        inRows('[data-keys="add-act"]'),
    );
  }

  /** What the joint's buttons lead to is the one that is always there. */
  function unjoin(action: (engine: DrawEngine) => void): void {
    void fromTheKeys(
      () => run(action),
      () => inRows('[data-keys="joint"]'),
    );
  }

  const within = (range: Readonly<NumberRange>) => ({
    min: range.min,
    max: range.max,
    step: range.step,
  });
</script>

<div class="animate" bind:this={rows}>
  {#if preview}
    <p class="sr-only" aria-live="polite">{said}</p>
  {/if}
  {#if note}
    <p class="hint note" role="note">{note}</p>
    {#if enter.scene === null}
      <button type="button" class="put" onmousedown={hold} onclick={() => run(putInScene)}>
        {WORDS.wrap}
      </button>
    {/if}
  {/if}

  <!--
    One press, one step, nothing hidden: a preset writes the rows below, which then show
    it and let any of it be changed (`animatePresets.ts`).
  -->
  <InspectorRow label={WORDS.presets.label}>
    <div class="chips" role="group" aria-label={WORDS.presets.aria}>
      {#each PRESET_GROUPS as group (group[0]?.id)}
        <!-- A leg and its other leg wrap as one: no line ends between the two. -->
        <span class="chip-group">
          {#each group as preset (preset.id)}
            <button
              type="button"
              class="chip"
              title={WORDS.presets.says[preset.id]}
              onmousedown={hold}
              onclick={() => keepPreset(preset)}
            >
              {WORDS.presets.choices[preset.id]}
            </button>
          {/each}
        </span>
      {/each}
    </div>
  </InspectorRow>
  {#if limbs}
    <p class="hint note" role="note">{limbs}</p>
  {/if}

  {@render line("enter", enter.kind === null)}
  <InspectorRow label={WORDS.enter.label} {keyHint}>
    {@render ways(enterWay)}
  </InspectorRow>
  {#if enter.kind === "pieces"}
    <p class="hint">{WORDS.enter.pieces}</p>
  {/if}
  <!-- The side an Uncovered comes from: its row, and no other entrance's. -->
  {#if entersFrom(enter.kind)}
    <InspectorRow label={WORDS.from.label}>
      {@render ways(fromWay)}
    </InspectorRow>
  {/if}
  <!--
    A picture that is drawn in (`playback.md` › "A picture is drawn in"): the order its
    own lines are taken in, when it has lines, and what happens to it either way.
  -->
  {#if drawsInOrder(enter.kind, enter.picture)}
    <InspectorRow label={WORDS.order.label}>
      {@render ways(orderWay)}
    </InspectorRow>
  {/if}
  {#if pictureHint}
    <p class="hint">{pictureHint}</p>
  {/if}
  <InspectorRow label={WORDS.start.label}>
    <InspectorSegmented
      ariaLabel={WORDS.start.aria}
      options={ENTER_START_OPTIONS}
      columns={1}
      value={enterStart(enter.with)}
      onPick={(v) => run((e) => e.setEntrance({ with: v === "with" }))}
    />
  </InspectorRow>
  <InspectorRow label={WORDS.speed.label}>
    {@render ways(speedWay)}
  </InspectorRow>
  <p class="hint">{WORDS.start.hint}</p>

  <!--
    Whether it stays (`playback.md` › "Things that leave"): to the end, as everything
    always did, or for a time counted from its arrival, after which it is gone.
  -->
  <InspectorRow label={WORDS.stays.label}>
    <div class="stack">
      <InspectorSegmented
        ariaLabel={WORDS.stays.aria}
        options={STAYS_OPTIONS}
        value={staysChoice(enter.stays)}
        onPick={(v) => run((e) => e.setStays(v === "for" ? staysFor(enter.stays) : null))}
      />
      {#if typeof enter.stays === "number"}
        <label class="field stay">
          <input
            type="text"
            use:numberField={{ ...STAY_RANGE, shown: staySeconds(enter.stays) ?? "" }}
            aria-label={WORDS.stays.seconds}
            value={staySeconds(enter.stays)}
            onchange={(event) => typed(event, readStay, (stay) => run((e) => e.setStays(stay)))}
          />
          <span class="unit">{WORDS.stays.unit}</span>
        </label>
      {/if}
    </div>
  </InspectorRow>
  {#if typeof enter.stays === "number"}
    <p class="hint">{WORDS.stays.hint}</p>
  {/if}

  <!--
    The joint: the point it turns about, and what it is pinned to (`rig.md`). Where it
    goes is a click on the board, which the engine reads: on an end of a stroke, on a
    line to cut it there, on a body to pin it to.
  -->
  <InspectorRow label={WORDS.joint.label}>
    <div class="stack" role="group" aria-label={WORDS.joint.aria}>
      {#if enter.joint === null}
        <button
          type="button"
          class="plain"
          data-keys="joint"
          aria-pressed={samePick(picking, { kind: "joint" })}
          onmousedown={hold}
          onclick={() => onPick({ kind: "joint" })}
        >
          {WORDS.joint.choose}
        </button>
      {:else}
        <p class="says">
          {enter.joint === "mixed" ? WORDS.joint.mixed : jointSays(enter.joint)}
        </p>
        <div class="pair lead">
          <button
            type="button"
            class="plain"
            data-keys="joint"
            aria-pressed={samePick(picking, { kind: "joint" })}
            onmousedown={hold}
            onclick={() => onPick({ kind: "joint" })}
          >
            {enter.joint === "mixed" ? WORDS.joint.choose : WORDS.joint.move}
          </button>
          <button
            type="button"
            class="plain"
            aria-label={WORDS.joint.removeAria}
            onmousedown={hold}
            onclick={() => unjoin((e) => e.clearJoint())}
          >
            {WORDS.joint.remove}
          </button>
          <button
            type="button"
            class="plain"
            aria-pressed={samePick(picking, { kind: "pin" })}
            onmousedown={hold}
            onclick={() => onPick({ kind: "pin" })}
          >
            {WORDS.joint.attach}
          </button>
          {#if enter.joint === "mixed" || enter.joint.to !== null}
            <button
              type="button"
              class="plain"
              onmousedown={hold}
              onclick={() => unjoin((e) => e.unpin())}
            >
              {WORDS.joint.detach}
            </button>
          {/if}
        </div>
        {#if enter.canCut}
          <!--
            The elbow of an arm that has its shoulder: a click on its line cuts it there,
            and one that misses the line does nothing — it never moves the joint above.
            Pressed, too, while "Choose it" has gone on along the stroke.
          -->
          <button
            type="button"
            class="plain wide"
            aria-pressed={samePick(picking, { kind: "along" })}
            onmousedown={hold}
            onclick={() => onPick({ kind: "along" })}
          >
            {WORDS.joint.another}
          </button>
        {/if}
      {/if}
    </div>
  </InspectorRow>
  {#if enter.joint === null || enter.canCut}
    <p class="hint">{jointHint(enter.joint !== null, enter.canCut, simple ? "tap" : "click")}</p>
  {/if}
  {#if enter.joint !== null && enter.joint !== "mixed" && enter.joint.to !== null}
    <InspectorRow label={WORDS.trails.label}>
      <InspectorSegmented
        ariaLabel={WORDS.trails.aria}
        options={TRAIL_OPTIONS}
        value={trailChoice(enter.joint.loose)}
        onPick={(v) => run((e) => e.setLoose(Number(v)))}
      />
    </InspectorRow>
  {/if}

  <!--
    What it keeps doing once it has arrived (`motion.md`): up to three motions, each with
    its own rows. Still is the absence of every one of them, so it is the first row's
    alone, and pressed when nothing is set.
  -->
  {@render line("move", enter.motionMixed)}
  {#if motions === null}
    {@const names = motionRowNames(0)}
    <div class="motion" role="group" aria-label={names.group}>
      <InspectorRow label={names.kinds} {keyHint}>
        {@render ways(
          kindsWay(names.kinds, null, motionChoice(enter), MOTION_KIND_OPTIONS, (e, v) =>
            e.setMotion(v === "still" ? null : (v as MotionKind)),
          ),
        )}
      </InspectorRow>
      {#if enter.motion !== null}
        <InspectorRow label={WORDS.speed.label}>
          {@render ways(tuningWay("speed", names.pace, 0, enter.motion, enter.motionSpeed))}
        </InspectorRow>
        {#if motionHasAmount(enter.motion)}
          <InspectorRow label={WORDS.motion.amount}>
            {@render ways(tuningWay("amount", names.amount, 0, enter.motion, enter.motionAmount))}
          </InspectorRow>
        {/if}
        {@render bending(0, names.bends, (stiff) => tuneShared({ stiff }))}
        <div class="checks">
          {#if wholeGroup}
            <!-- Neither ticked nor clear when some of the group move as one and some alone. -->
            <label class="check">
              <input
                type="checkbox"
                checked={enter.motionTogether === true}
                indeterminate={enter.motionTogether === null}
                onchange={(event) => tuneShared({ together: event.currentTarget.checked })}
              />
              <span>{WORDS.motion.together}</span>
            </label>
          {/if}
          <!-- Neither ticked nor clear when some of them move all the time and some do not. -->
          <label class="check">
            <input
              type="checkbox"
              checked={enter.motionGoing === true}
              indeterminate={enter.motionGoing === null}
              onchange={(event) => tuneShared({ going: event.currentTarget.checked })}
            />
            <span>{WORDS.motion.going}</span>
          </label>
        </div>
        {#if saysGoingNowhere(enter.motionGoing, enter.goingNowhere)}
          <p class="hint note" role="note">{WORDS.motion.goingNowhere}</p>
        {/if}
      {/if}
      <p class="hint">{WORDS.motion.mixed}</p>
    </div>
  {:else}
    {@const first = motions[0]}
    {@const names = motionRowNames(0)}
    <div class="motion" role="group" aria-label={names.group}>
      <InspectorRow label={names.kinds} {keyHint}>
        {@render ways(
          kindsWay(names.kinds, 0, first?.kind ?? "still", MOTION_KIND_OPTIONS, (e, v) =>
            writeFirst(e, v as MotionChoice),
          ),
        )}
      </InspectorRow>
      {#if first}
        {@render tuning(first)}
      {/if}
    </div>
    {#each simple ? [] : motions.slice(1) as row (row.index)}
      {@const names = motionRowNames(row.index)}
      <div class="motion also" role="group" aria-label={names.group}>
        <InspectorRow label={names.kinds}>
          {@render ways(
            kindsWay(names.kinds, row.index, row.kind, ALSO_KIND_OPTIONS, (e, v) =>
              e.setMotionAt(row.index, v as MotionKind),
            ),
          )}
        </InspectorRow>
        {@render tuning(row)}
        <button
          type="button"
          class="plain"
          aria-label={WORDS.motion.removeNamed(names.kinds)}
          onmousedown={hold}
          onclick={() =>
            void fromTheKeys(
              () => moves((e) => e.setMotionAt(row.index, null)),
              () => inRows(`[data-row="move-${row.index - 1}"] [tabindex="0"]`),
            )}
        >
          {WORDS.motion.remove}
        </button>
      </div>
    {/each}
    {#if simple}
      {#if motions.length > 1}
        <p class="hint">{alsoMoves(motions.length - 1)}</p>
      {/if}
    {:else if adding && mayAdd}
      {@const names = motionRowNames(motions.length)}
      <div class="motion also" role="group" aria-label={names.group}>
        <InspectorRow label={names.kinds}>
          {@render ways(
            kindsWay(names.kinds, motions.length, null, ALSO_KIND_OPTIONS, (e, v) => {
              adding = false;
              e.setMotionAt(motions.length, v as MotionKind);
            }),
          )}
        </InspectorRow>
        <button
          type="button"
          class="plain"
          onmousedown={hold}
          onclick={() =>
            void fromTheKeys(
              () => (adding = false),
              () => inRows('[data-keys="also"]'),
            )}
        >
          {WORDS.motion.notAfterAll}
        </button>
      </div>
    {:else if mayAdd}
      <button
        type="button"
        class="plain wide"
        onmousedown={hold}
        data-keys="also"
        onclick={() =>
          void fromTheKeys(
            () => (adding = true),
            () => inRows(`[data-row="move-${motions?.length ?? 0}"] [tabindex="0"]`),
          )}
      >
        {WORDS.motion.also}
      </button>
    {/if}
    <p class="hint">{WORDS.motion.hint}</p>
  {/if}

  <!--
    What it does once (`rig.md` › Acts): a list in the order they happen. One is open at
    a time, and the one the pointer or the focus is on is shown on the board as it is
    when that act is done — so a slider turned turns the arm.
  -->
  <InspectorRow label={WORDS.acts.label}>
    <div
      class="stack"
      role="group"
      aria-label={WORDS.acts.aria}
      bind:this={actList}
      onpointerenter={() => (overActs = true)}
      onpointerleave={() => {
        overActs = false;
        letGo();
      }}
      onfocusout={onActsFocusOut}
    >
      {#if acts === "mixed"}
        <p class="says">{WORDS.acts.mixed}</p>
        <div class="pair">
          <button
            type="button"
            class="plain"
            onmousedown={hold}
            data-keys="add-act"
            onclick={addAct}
          >
            {WORDS.acts.add}
          </button>
          <button
            type="button"
            class="plain"
            aria-label={WORDS.acts.removeAllAria}
            onmousedown={hold}
            onclick={() =>
              void fromTheKeys(
                () => run((e) => e.clearActs()),
                () => inRows('[data-keys="add-act"]'),
              )}
          >
            {WORDS.acts.removeAll}
          </button>
        </div>
      {:else}
        {#if acts.length > 0}
          <ol class="acts">
            {#each acts as act, index (index)}
              {@const row = actRow(act)}
              {@const open = openAct === index}
              <li
                class="act"
                class:open
                class:shown={shownAct === index}
                role="group"
                aria-label={WORDS.acts.named(index + 1)}
                data-act={index}
                onpointerenter={() => showAct(index)}
                onfocusin={() => showAct(index)}
              >
                <button
                  type="button"
                  class="head"
                  aria-expanded={open}
                  aria-controls={`animate-act-${index}`}
                  onmousedown={hold}
                  onclick={() => (openAct = open ? null : index)}
                >
                  <span class="chevron" aria-hidden="true"></span>
                  <span class="summary">{actSummary(act)}</span>
                </button>
                {#if open}
                  <div class="body" id={`animate-act-${index}`}>
                    <div class="fields">
                      <label class="field">
                        <span>{WORDS.acts.after}</span>
                        <input
                          type="text"
                          use:numberField={{ ...ACT_AFTER_RANGE, shown: seconds(row.at) }}
                          aria-label={WORDS.acts.afterAria}
                          data-field="at"
                          value={seconds(row.at)}
                          onchange={(event) =>
                            typed(
                              event,
                              (text) => readSeconds(text, ACT_AFTER_RANGE),
                              (at, field) => writeAct(index, { at }, field),
                            )}
                        />
                        <span class="unit">{WORDS.acts.unit}</span>
                      </label>
                      <label class="field">
                        <span>{WORDS.acts.over}</span>
                        <input
                          type="text"
                          use:numberField={{ ...ACT_OVER_RANGE, shown: seconds(row.over) }}
                          aria-label={WORDS.acts.overAria}
                          data-field="over"
                          value={seconds(row.over)}
                          onchange={(event) =>
                            typed(
                              event,
                              (text) => readSeconds(text, ACT_OVER_RANGE),
                              (over) => writeAct(index, { over }),
                            )}
                        />
                        <span class="unit">{WORDS.acts.unit}</span>
                      </label>
                    </div>
                    <div class="turn">
                      <label class="field">
                        <span>{WORDS.acts.turn}</span>
                        <input
                          type="text"
                          use:numberField={{ ...ACT_TURN_RANGE, shown: shownTurn(row.turn) }}
                          aria-label={WORDS.acts.turnAria}
                          data-field="turn"
                          value={shownTurn(row.turn)}
                          oninput={(event) =>
                            draft(
                              index,
                              readNumber(event.currentTarget.value, ACT_TURN_RANGE),
                              (turn) => ({ turn }),
                            )}
                          onchange={(event) =>
                            typed(
                              event,
                              (text) => readNumber(text, ACT_TURN_RANGE),
                              (turn) => writeAct(index, { turn }),
                            )}
                        />
                        <span class="unit">°</span>
                      </label>
                      <!--
                        Half a turn either way. Dragging shows the pose and writes once on
                        release, so a drag is one step of undo and not one per degree.
                      -->
                      <input
                        type="range"
                        {...within(ACT_TURN_SLIDER)}
                        aria-label={WORDS.acts.turn}
                        aria-valuetext={`${shownTurn(row.turn)}°`}
                        value={sliderTurn(row.turn)}
                        oninput={(event) => {
                          turning = true;
                          onPreviewAct(index, { turn: Number(event.currentTarget.value) });
                        }}
                        onchange={(event) => commitTurn(index, event.currentTarget.value)}
                        onpointerup={(event) => commitTurn(index, event.currentTarget.value)}
                      />
                    </div>
                    {#if !simple}
                      <div class="fields">
                        <label class="field">
                          <span>{WORDS.acts.across}</span>
                          <input
                            type="text"
                            use:numberField={{ shown: shownMove(row.dx) }}
                            aria-label={WORDS.acts.acrossAria}
                            data-field="dx"
                            value={shownMove(row.dx)}
                            oninput={(event) =>
                              draft(index, readMove(event.currentTarget.value), (dx) => ({ dx }))}
                            onchange={(event) =>
                              typed(event, readMove, (dx) => writeAct(index, { dx }))}
                          />
                        </label>
                        <label class="field">
                          <span>{WORDS.acts.down}</span>
                          <input
                            type="text"
                            use:numberField={{ shown: shownMove(row.dy) }}
                            aria-label={WORDS.acts.downAria}
                            data-field="dy"
                            value={shownMove(row.dy)}
                            oninput={(event) =>
                              draft(index, readMove(event.currentTarget.value), (dy) => ({ dy }))}
                            onchange={(event) =>
                              typed(event, readMove, (dy) => writeAct(index, { dy }))}
                          />
                        </label>
                      </div>
                      <div class="fields">
                        <label class="field">
                          <span>{WORDS.acts.size}</span>
                          <input
                            type="text"
                            use:numberField={{ ...ACT_SIZE_RANGE, shown: sizePercent(row.scale) }}
                            aria-label={WORDS.acts.sizeAria}
                            data-field="scale"
                            value={sizePercent(row.scale)}
                            oninput={(event) =>
                              draft(index, readSize(event.currentTarget.value), (scale) => ({
                                scale,
                              }))}
                            onchange={(event) =>
                              typed(event, readSize, (scale) => writeAct(index, { scale }))}
                          />
                          <span class="unit">%</span>
                        </label>
                      </div>
                      <InspectorSegmented
                        ariaLabel={WORDS.acts.seen}
                        options={ACT_SEEN_OPTIONS}
                        value={actSeen(row.seen)}
                        onPick={(v) => writeAct(index, { seen: v === "shown" })}
                      />
                      <label class="check">
                        <input
                          type="checkbox"
                          checked={row.bounce}
                          onchange={(event) =>
                            writeAct(index, { bounce: event.currentTarget.checked })}
                        />
                        <span>{WORDS.acts.bounce}</span>
                      </label>
                    {/if}
                    <div class="pair">
                      <button
                        type="button"
                        class="plain"
                        aria-pressed={samePick(picking, { kind: "aim", act: index })}
                        onmousedown={hold}
                        onclick={() => onPick({ kind: "aim", act: index })}
                      >
                        {WORDS.acts.pointAt}
                      </button>
                      <!--
                        Where the act takes it: a click on the board, and the engine
                        writes the Move across and down that put its place there.
                      -->
                      <button
                        type="button"
                        class="plain"
                        aria-pressed={samePick(picking, { kind: "move", act: index })}
                        onmousedown={hold}
                        onclick={() => onPick({ kind: "move", act: index })}
                      >
                        {WORDS.acts.moveTo}
                      </button>
                      {#if canReach && !simple}
                        <button
                          type="button"
                          class="plain"
                          aria-pressed={samePick(picking, { kind: "reach", act: index })}
                          onmousedown={hold}
                          onclick={() => onPick({ kind: "reach", act: index })}
                        >
                          {WORDS.acts.reachFor}
                        </button>
                      {/if}
                      <button
                        type="button"
                        class="plain"
                        aria-label={WORDS.acts.removeNamed(index + 1)}
                        onmousedown={hold}
                        onclick={() => removeAct(index)}
                      >
                        {WORDS.acts.remove}
                      </button>
                    </div>
                  </div>
                {/if}
              </li>
            {/each}
          </ol>
        {/if}
        <button
          type="button"
          class="plain wide"
          disabled={!canAddAct(acts)}
          aria-describedby={canAddAct(acts) ? undefined : "animate-acts-full"}
          onmousedown={hold}
          data-keys="add-act"
          onclick={addAct}
        >
          {WORDS.acts.add}
        </button>
        {#if !canAddAct(acts)}
          <p class="says" id="animate-acts-full">{WORDS.acts.full}</p>
        {/if}
        {#if acts.length > 0 && !simple}
          <!-- Neither ticked nor clear when some start over and some do not. -->
          <div class="every">
            <label class="check">
              <input
                type="checkbox"
                checked={typeof enter.actsEvery === "number"}
                indeterminate={enter.actsEvery === "mixed"}
                onchange={(event) => {
                  const every = event.currentTarget.checked ? everyDefault(acts) : null;
                  run((e) => e.setActsEvery(every));
                }}
              />
              <span>{WORDS.acts.again}</span>
            </label>
            <label class="field">
              <input
                type="text"
                use:numberField={{
                  ...ACTS_EVERY_RANGE,
                  shown: typeof enter.actsEvery === "number" ? seconds(enter.actsEvery) : "",
                }}
                aria-label={WORDS.acts.againAria}
                disabled={typeof enter.actsEvery !== "number"}
                value={typeof enter.actsEvery === "number" ? seconds(enter.actsEvery) : ""}
                onchange={(event) =>
                  typed(
                    event,
                    (text) => readSeconds(text, ACTS_EVERY_RANGE),
                    (every) => run((e) => e.setActsEvery(every)),
                  )}
              />
              <span class="unit">{WORDS.acts.unit}</span>
            </label>
          </div>
        {/if}
      {/if}
    </div>
  </InspectorRow>
  <p class="hint">
    {WORDS.acts.hint}
  </p>

  {#if onPlayScene && playable !== null}
    <button
      type="button"
      class="plain wide play"
      aria-pressed={playingScene}
      onmousedown={hold}
      onclick={() => onPlayScene(playable)}
    >
      <span aria-hidden="true">{playingScene ? "■" : "▶"}</span>
      {playingScene ? VIDEO_WORDS.scene.stop : VIDEO_WORDS.scene.play}
    </button>
  {/if}
</div>

{#snippet line(group: PreviewGroup, mixed: boolean)}
  {#if preview}
    <PreviewLine
      {group}
      state={shown}
      {mixed}
      {lessMotion}
      {finger}
      {simple}
      onShowIt={() => void fromTheLine(preview.onShowIt)}
      onUndo={() => void fromTheLine(preview.onUndo)}
      onOver={onLineOver}
      onAway={onLineAway}
    />
  {/if}
{/snippet}

{#snippet ways(way: Way)}
  <ChoiceRow
    id={way.id}
    ariaLabel={way.ariaLabel}
    options={way.options}
    columns={way.columns}
    value={way.value}
    trying={shown.trying?.choice.row === way.id ? shown.trying.choice.value : null}
    still={shown.still}
    onTry={(value, by) => preview?.onTry(choiceOf(way, value), by)}
    onLeave={leaveTrying}
    onKeep={(value) => void keepWay(way, value)}
  />
{/snippet}

{#snippet tuning(row: MotionRow)}
  {@const names = motionRowNames(row.index)}
  <InspectorRow label={WORDS.speed.label}>
    {@render ways(tuningWay("speed", names.pace, row.index, row.kind, row.speed))}
  </InspectorRow>
  {#if motionHasAmount(row.kind)}
    <InspectorRow label={WORDS.motion.amount}>
      {@render ways(tuningWay("amount", names.amount, row.index, row.kind, row.amount))}
    </InspectorRow>
  {/if}
  {@render bending(row.index, names.bends, (stiff) => tune(row, { stiff }))}
  <div class="checks">
    {#if wholeGroup}
      <label class="check">
        <input
          type="checkbox"
          checked={row.together}
          onchange={(event) => tune(row, { together: event.currentTarget.checked })}
        />
        <span>{WORDS.motion.together}</span>
      </label>
    {/if}
    {#if !simple}
      <!-- Neither ticked nor clear for a share of the cycle a script wrote that is neither. -->
      <label class="check">
        <input
          type="checkbox"
          checked={row.otherBeat === true}
          indeterminate={row.otherBeat === null}
          onchange={(event) => tune(row, { offset: event.currentTarget.checked ? OTHER_BEAT : 0 })}
        />
        <span>{WORDS.motion.otherBeat}</span>
      </label>
    {/if}
    <label class="check">
      <input
        type="checkbox"
        checked={row.going}
        onchange={(event) => tune(row, { going: event.currentTarget.checked })}
      />
      <span>{WORDS.motion.going}</span>
    </label>
  </div>
  {#if saysGoingNowhere(row.going, enter.goingNowhere)}
    <p class="hint note" role="note">{WORDS.motion.goingNowhere}</p>
  {/if}
{/snippet}

<!--
  Whether a swing or a flap bends a drawn line or turns it as one stiff piece. Only where
  the engine says motion `index` has a line to bend (`enter.bends`): a box has no such row.
-->
{#snippet bending(index: number, ariaLabel: string, write: (stiff: boolean) => void)}
  {@const bends = bendsRow(enter.bends, index)}
  {#if bends}
    <InspectorRow label={WORDS.motion.bends}>
      <div class="bends">
        <InspectorSegmented
          {ariaLabel}
          options={BENDS_OPTIONS}
          value={bends.value}
          onPick={(v) => write(bendsStiff(v as Bends))}
        />
      </div>
    </InspectorRow>
  {/if}
{/snippet}

<style>
  .hint {
    margin: 0 0 12px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  /* What stands in the way of everything below it: said first, and not in grey. */
  .note {
    padding: 6px 8px;
    border-radius: var(--r-sm);
    background: var(--accent-subtle);
    color: var(--ink);
  }

  .note:has(+ .put) {
    margin-bottom: 6px;
  }

  .put {
    width: 100%;
    min-height: 28px;
    margin-bottom: 12px;
    padding: 0 8px;
    border: 1px solid var(--accent);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--accent-text);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .put:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .says {
    margin: 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--ink);
  }

  .stack {
    display: grid;
    gap: 6px;
    min-width: 0;
  }

  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
  }

  /* The seconds after which a thing leaves, under the choice that has them. */
  .field.stay {
    width: calc(50% - 2px);
    justify-self: end;
  }

  /* The first column holds the longer words, "Attach it to…" among them: it is the wider. */
  .pair.lead {
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  /* A pair too long for one line — « Fait un pas », « Fait un pas, autre jambe » — takes two. */
  .chip-group {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  /*
    "Along its length" is twice the words of "Not at all": halves of the row left the one
    with no margin and the other with a wide one. Each is as wide as its words, and they
    share what is left.
  */
  .bends :global(.seg button) {
    flex: 1 1 auto;
  }

  .chip {
    height: 24px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: 12px;
    background: var(--track);
    color: var(--fg-strong);
    font-size: 11px;
    white-space: nowrap;
  }

  .plain {
    min-width: 0;
    height: 28px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--fg-strong);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .plain.wide {
    width: 100%;
    margin-bottom: 12px;
  }

  .stack .plain.wide {
    margin-bottom: 0;
  }

  .chip:hover,
  .plain:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  /* A button that is waiting for a click on the board, and Stop while it plays. */
  .plain[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
  }

  .play {
    font-weight: 600;
  }

  .motion.also {
    padding-top: 10px;
    border-top: 1px dashed var(--line);
  }

  .motion.also > .plain {
    width: 100%;
    margin-bottom: 12px;
  }

  /* A motion's boxes are one block: nearer each other than the rows are. */
  .checks {
    display: grid;
    gap: 6px;
    margin-bottom: 12px;
  }

  .checks .check {
    margin-bottom: 0;
  }

  .check {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 12px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--ink);
    cursor: pointer;
  }

  .check input {
    flex: none;
    width: 14px;
    height: 14px;
    margin: 1px 0 0;
    accent-color: var(--accent);
  }

  .acts {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .act {
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
  }

  /* The act the board is showing. */
  .act.shown {
    border-color: var(--accent);
  }

  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border-radius: 5px;
    color: var(--fg-strong);
    font-size: 11px;
    text-align: left;
  }

  .head:hover {
    background: var(--bg-hover);
  }

  .summary {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chevron {
    flex: none;
    width: 5px;
    height: 5px;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
    transform: rotate(-45deg);
  }

  .act.open .chevron {
    transform: rotate(45deg) translate(-1px, -1px);
  }

  .body {
    display: grid;
    gap: 6px;
    padding: 6px 8px 8px;
    border-top: 1px solid var(--line);
  }

  .body .check {
    margin-bottom: 0;
  }

  .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    align-items: center;
  }

  /* A turn's number is the widest a field here holds — a pointing writes −29.95 — and
     the slider has what is left of the line. */
  .turn {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .turn .field {
    flex: none;
    width: 92px;
  }

  .field {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    font-size: 11px;
    color: var(--muted);
  }

  .field input {
    flex: 1;
    min-width: 0;
    width: 100%;
    height: 26px;
    box-sizing: border-box;
    padding: 0 4px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }

  .field input:disabled {
    opacity: 0.45;
  }

  .unit {
    flex: none;
  }

  input[type="range"] {
    width: 100%;
    min-width: 0;
    margin: 0;
    accent-color: var(--accent);
  }

  .every {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 64px;
    gap: 6px;
    align-items: center;
  }

  .every .check {
    margin-bottom: 0;
  }

  .chip:focus-visible,
  .plain:focus-visible,
  .head:focus-visible,
  .check input:focus-visible,
  .field input:focus-visible,
  input[type="range"]:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* The panel itself moves nothing for someone who asked for less of it. */
  @media (prefers-reduced-motion: reduce) {
    .animate :global(button),
    .animate :global(input) {
      transition: none;
    }
  }
</style>
