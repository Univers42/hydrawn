<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { errorWords } from "$lib/host/errorWords.ts";
  import { readsFrench } from "$lib/host/language.ts";
  import { BROWSER_MODE } from "$lib/mode.ts";

  // Ours: SvelteKit's own page for this is a number and two words, "500 Internal Error",
  // with nothing to press. A file of the app that is not there yet never gets here: it is
  // looked for again (`hooks.client.ts`).
  const missing = $derived(page.status === 404);
  const language = typeof navigator === "undefined" ? undefined : navigator.language;
  const words = errorWords(language);
</script>

<svelte:head>
  <title>{missing ? words.noSuchPage : words.couldNotOpen.replace(/\.$/, "")} · Hydrawn</title>
</svelte:head>

<main lang={readsFrench(language) ? "fr" : "en"}>
  <p role="alert">{missing ? words.nothingHere : words.couldNotOpen}</p>
  {#if BROWSER_MODE}
    <p class="kept">{words.kept}</p>
  {/if}
  {#if missing}
    <a href={resolve("/")}>{words.toDrawing}</a>
  {:else}
    <button type="button" onclick={() => location.reload()}>{words.again}</button>
  {/if}
</main>

<style>
  main {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 12px;
    min-height: 70vh;
    padding: 24px;
    text-align: center;
  }

  p {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--ink);
  }

  .kept {
    font-weight: 400;
    color: var(--muted);
  }

  a,
  button {
    display: inline-grid;
    place-items: center;
    min-height: 40px;
    padding: 0 16px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }

  a:hover,
  button:hover {
    background: var(--bg);
  }

  a:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
