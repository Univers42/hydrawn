<script lang="ts">
  /**
   * How far the one thing selected is turned, typed: the handle above its box, by number,
   * so a turn can be read, repeated and undone to nothing. The oracle has the same field
   * in its Stats panel (`Stats/Angle.tsx@1118751f:29-103`), and its Shift step of fifteen;
   * this app has one panel, and it is here.
   *
   * One component, for the desktop's Arrange section and the phone's and the tablet's
   * selection actions. Whether there is an angle to show is the engine's to say
   * (`selectionStyle().angle`): not for a frame, nor for several things.
   */
  import { tick } from "svelte";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import InspectorRow from "./InspectorRow.svelte";
  import { DRAW_WORDS } from "./drawWords.ts";
  import { readAngle, steppedAngle } from "./lettering.ts";

  let {
    angle,
    run,
  }: {
    /** In degrees, clockwise from upright. */
    angle: number;
    /** Runs an engine action and reads the panel back. */
    run: (action: (engine: DrawEngine) => void) => void;
  } = $props();

  async function typed(event: Event): Promise<void> {
    const field = event.currentTarget as HTMLInputElement;
    const degrees = readAngle(field.value);
    if (degrees !== null) run((e) => e.setSelectionAngle(degrees));
    await tick();
    // A whole turn more is the same angle, and nothing was written: say what it is.
    if (field.isConnected) field.value = field.dataset.shown ?? "";
  }

  /** Shift with an arrow: the next fifteen. Alone, the field's own step of one. */
  function onKeydown(event: KeyboardEvent & { currentTarget: HTMLInputElement }): void {
    if (!event.shiftKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    const from = readAngle(event.currentTarget.value) ?? angle;
    const degrees = steppedAngle(from, event.key === "ArrowUp");
    run((e) => e.setSelectionAngle(degrees));
  }
</script>

<InspectorRow label={`${DRAW_WORDS.angle.label} — ${DRAW_WORDS.angle.degrees(angle)}`}>
  <input
    type="number"
    step={1}
    aria-label={DRAW_WORDS.angle.typed}
    data-shown={angle}
    value={angle}
    onkeydown={onKeydown}
    onchange={(event) => void typed(event)}
  />
</InspectorRow>

<style>
  input {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }
</style>
