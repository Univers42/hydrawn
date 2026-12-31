<script lang="ts">
  /**
   * Shows or hides the tracing pictures, in one press: a button of a tablet's column and of
   * a phone's strip while the pen is held (`docs/reference/tracing.md`). Looking at the
   * drawing without the picture under it is what a hand that traces does most.
   */
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { TracingFacts } from "@osionos/draw-engine/types";
  import Icon from "./Icon.svelte";
  import { TRACE_WORDS as words } from "./traceWords.ts";

  let {
    tracing,
    run,
  }: {
    tracing: TracingFacts;
    run: (action: (engine: DrawEngine) => void) => void;
  } = $props();

  const name = $derived(`${words.title}: ${tracing.shown ? words.hide : words.show}`);
</script>

<button
  type="button"
  class:on={tracing.shown}
  aria-label={name}
  title={tracing.hushed ? words.hushed : name}
  disabled={tracing.hushed}
  onmousedown={(event) => event.preventDefault()}
  onclick={() => run((e) => e.setUnderlaysShown(!tracing.shown))}
>
  <Icon name={tracing.shown ? "tracing" : "tracingOff"} size={16} />
</button>

<style>
  button {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    color: var(--ink);
  }

  button.on {
    color: var(--accent-text);
    background: var(--accent-subtle);
  }

  button:disabled {
    opacity: 0.5;
  }
</style>
