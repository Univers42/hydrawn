<script lang="ts">
  import type { VideoStep, VideoStepId } from "../video/steps.ts";
  import { VIDEO_WORDS } from "../video/words.ts";

  /**
   * The strip of steps at the top of the board tab: the order a video is made in, each
   * step a button that opens its section of the panel and folds the other steps'
   * (`video/steps.ts`). Not tabs and not pages — the sections are all still there under
   * it, and she can open any of them by hand.
   *
   * It draws the steps it is given and nothing else: which are on offer, and which she is
   * on, are `stepsOnOffer` and `currentStep`.
   */
  let {
    steps,
    current,
    onStep,
  }: {
    steps: readonly VideoStep[];
    /** The step she is on, or `null` when the sections are folded some other way. */
    current: VideoStepId | null;
    onStep: (step: VideoStepId) => void;
  } = $props();

  const words = VIDEO_WORDS.steps;
</script>

{#if steps.length > 1}
  <nav class="steps" aria-label={words.label}>
    <ol>
      {#each steps as step, index (step.id)}
        <li>
          <!--
            The press is kept from taking the focus, as every button of the panel's is:
            the keys stay where they were.
          -->
          <button
            type="button"
            class:on={current === step.id}
            aria-current={current === step.id ? "step" : undefined}
            onmousedown={(event) => event.preventDefault()}
            onclick={() => onStep(step.id)}
          >
            <span class="number" aria-hidden="true">{index + 1}</span>
            {words.names[step.id]}
          </button>
        </li>
      {/each}
    </ol>
    <p class="hint">{current ? words.hints[current] : ""}</p>
  </nav>
{/if}

<style>
  .steps {
    margin-bottom: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
  }

  /* As many to a line as fit, each as wide as its word, and the rest under them: five
     steps do not fit one line of a panel this narrow, and a step cut short is a step
     nobody can read. */
  ol {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    min-width: 0;
  }

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    width: 100%;
    min-height: 28px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  button:hover {
    background: var(--bg-hover);
  }

  button.on {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .number {
    display: grid;
    place-items: center;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: var(--bg-hover);
    color: var(--fg-strong);
    font-size: 10px;
    font-weight: 700;
  }

  button.on .number {
    background: rgba(255, 255, 255, 0.25);
    color: #fff;
  }

  /* One line kept whether or not there is a hint, so the sections do not jump. */
  .hint {
    min-height: 15px;
    margin: 6px 0 0;
    font-size: 11px;
    line-height: 1.35;
    color: var(--muted);
  }

  /* A finger's size, on the screens that are touched. */
  @media (pointer: coarse) {
    button {
      min-height: 40px;
    }
  }

  /* Reduced motion: nothing of this row eases, as nothing of the panel's does. */
  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
</style>
