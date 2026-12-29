<script lang="ts">
  import { onMount } from "svelte";
  import { loadDrawEngine, type DrawEngine } from "@osionos/draw-engine/engine";
  import { DrawCanvas } from "@osionos/draw-engine/svelte";
  import { Scene } from "@osionos/draw-engine/types";
  import {
    answer,
    capabilities,
    type BenchHost,
    type Capability,
  } from "$lib/bench/capabilities.ts";
  import { runBench, type BenchResult } from "$lib/bench/run.ts";
  import { BENCH_WORDS as words } from "$lib/bench/words.ts";

  /**
   * `/bench`: what this browser can record and export, and how fast this device draws
   * (`docs/reference/bench.md`). The budgets in the test suite say what a developer's
   * machine and CI do; this says what the device in a person's hand does, which they do
   * not. Nothing is saved and nothing leaves the page.
   *
   * Ours: Excalidraw has no such page.
   */
  const scene = new Scene([]);
  let engineUp = $state(false);
  let engine: DrawEngine | null = null;
  let stage = $state<HTMLDivElement | null>(null);
  let table = $state<Capability[]>([]);
  let results = $state<BenchResult[]>([]);
  let status = $state<"idle" | "running" | "done">("idle");
  let failure = $state<string | null>(null);
  let copied = $state(false);

  onMount(() => {
    void capabilities(window as unknown as BenchHost).then((rows) => (table = rows));
    void loadDrawEngine().then(
      () => (engineUp = true),
      (cause: unknown) => (failure = cause instanceof Error ? cause.message : String(cause)),
    );
  });

  async function measure(): Promise<void> {
    const canvas = stage?.querySelector("canvas");
    if (!engine || !canvas || status === "running") return;
    status = "running";
    results = [];
    failure = null;
    copied = false;
    try {
      await runBench(engine, canvas, (result) => (results = [...results, result]));
    } catch (cause) {
      failure = cause instanceof Error ? cause.message : String(cause);
    } finally {
      status = "done";
    }
  }

  /** The whole page as text, for a message to whoever asked. */
  function asText(): string {
    const can = table.map((row) => `${row.name}: ${answer(row)}`);
    const fast = results.flatMap((result) => [
      result.name,
      ...result.lines.map((line) => `  ${line}`),
    ]);
    return [words.can, ...can, "", words.speed, ...fast].join("\n");
  }

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(asText());
      copied = true;
    } catch {
      copied = false;
    }
  }
</script>

<svelte:head>
  <title>{words.title}</title>
</svelte:head>

<div class="bench">
  <h1>{words.title}</h1>
  <p>{words.lead}</p>

  <section aria-labelledby="bench-can">
    <h2 id="bench-can">{words.can}</h2>
    <table>
      <tbody>
        {#each table as row (row.name)}
          <tr>
            <th scope="row">{row.name}</th>
            <td class:yes={row.has === true} class:no={row.has === false}>{answer(row)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section aria-labelledby="bench-speed">
    <h2 id="bench-speed">{words.speed}</h2>
    <p>{words.took}</p>
    <div class="actions">
      <button type="button" onclick={measure} disabled={!engineUp || status === "running"}>
        {status === "running" ? words.measuring : status === "done" ? words.again : words.measure}
      </button>
      {#if status === "done" && results.length > 0}
        <button type="button" onclick={copy}>{copied ? words.copied : words.copy}</button>
      {/if}
    </div>
    {#if failure}
      <p role="alert">{words.failed} {failure}</p>
    {/if}
    <dl aria-label={words.speed} aria-live="polite">
      {#each results as result (result.name)}
        <dt>{result.name}</dt>
        {#each result.lines as line (line)}
          <dd>{line}</dd>
        {/each}
      {/each}
    </dl>
    <!-- Under the results, so they are what is seen: the board the measurements run on. -->
    <div class="stage" bind:this={stage} aria-hidden="true">
      {#if engineUp}
        <DrawCanvas {scene} ariaLabel="" onReady={(next) => (engine = next)} />
      {/if}
    </div>
  </section>
</div>

<style>
  .bench {
    max-width: 960px;
    margin: 0 auto;
    padding: 16px;
    overflow-y: auto;
    height: 100%;
    box-sizing: border-box;
    color: var(--fg-strong);
  }

  h1 {
    font-size: 20px;
  }

  h2 {
    font-size: 16px;
    margin-top: 24px;
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  th,
  td {
    text-align: left;
    padding: 6px 8px;
    border-bottom: 1px solid var(--line);
    font-weight: 400;
    vertical-align: top;
    overflow-wrap: anywhere;
  }

  td.yes {
    font-weight: 600;
  }

  td.no {
    color: var(--fg-muted, var(--fg));
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 8px 0;
  }

  button {
    min-height: 44px;
    padding: 0 16px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
  }

  button:disabled {
    opacity: 0.6;
  }

  /* The board the measurements run on: a 16:9 stage as wide as the page, so a phone
     measures a phone's canvas. */
  .stage {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    border: 1px solid var(--line);
    border-radius: 8px;
    overflow: hidden;
    pointer-events: none;
  }

  dt {
    margin-top: 12px;
    font-weight: 600;
  }

  dd {
    margin: 2px 0 0 0;
  }

  /* A phone: a row's name over its answer, not beside it. */
  @media (max-width: 560px) {
    th,
    td {
      display: block;
      border-bottom: 0;
    }

    td {
      border-bottom: 1px solid var(--line);
      padding-top: 0;
    }
  }
</style>
