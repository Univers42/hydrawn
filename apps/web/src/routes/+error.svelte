<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { COULD_NOT_OPEN } from "$lib/host/startAgain.ts";
  import { BROWSER_MODE } from "$lib/mode.ts";

  // Ours: SvelteKit's own page for this is a number and two words, "500 Internal Error",
  // with nothing to press. A file of the app that is not there yet never gets here: it is
  // looked for again (`hooks.client.ts`).
  const missing = $derived(page.status === 404);
</script>

<svelte:head>
  <title>{missing ? "No such page" : "This page could not open"} · Hydrawn</title>
</svelte:head>

<main>
  <p role="alert">{missing ? "There is no page at this address." : COULD_NOT_OPEN}</p>
  {#if BROWSER_MODE}
    <p class="kept">Your drawings are kept in this browser.</p>
  {/if}
  {#if missing}
    <a href={resolve("/")}>Go to your drawing</a>
  {:else}
    <button type="button" onclick={() => location.reload()}>Load it again</button>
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
