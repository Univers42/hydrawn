<script lang="ts">
  /**
   * How far the one thing selected is turned, typed: the handle above its box, by number,
   * so a turn can be read, repeated and undone to nothing. The oracle has the same field
   * in its Stats panel (`Stats/Angle.tsx@1118751f:29-103`), and its Shift step of fifteen;
   * this app has one panel, and it is here.
   *
   * One component, for the desktop's Style section, by the rows of a text, and the phone's and the tablet's
   * selection actions. Whether there is an angle to show is the engine's to say
   * (`selectionStyle().angle`): not for a frame, nor for several things.
   */
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import InspectorRow from "./InspectorRow.svelte";
  import { DRAW_WORDS } from "./drawWords.ts";
  import { readAngle, steppedAngle } from "./lettering.ts";
  import { numberField } from "./numberField.ts";

  let {
    angle,
    run,
  }: {
    /** In degrees, clockwise from upright. */
    angle: number;
    /** Runs an engine action and reads the panel back. */
    run: (action: (engine: DrawEngine) => void) => void;
  } = $props();

  const shown = $derived(DRAW_WORDS.decimal(angle));

  // A whole turn more is the same angle: nothing is written, and the field says what it is.
  function typed(event: Event & { currentTarget: HTMLInputElement }): void {
    const degrees = readAngle(event.currentTarget.value);
    if (degrees !== null) run((e) => e.setSelectionAngle(degrees));
  }
</script>

<InspectorRow label={`${DRAW_WORDS.angle.label} — ${DRAW_WORDS.angle.degrees(angle)}`}>
  <input
    type="text"
    use:numberField={{ shown, shifted: steppedAngle }}
    aria-label={DRAW_WORDS.angle.typed}
    value={shown}
    onchange={typed}
  />
</InspectorRow>

<style>
  input {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }
</style>
