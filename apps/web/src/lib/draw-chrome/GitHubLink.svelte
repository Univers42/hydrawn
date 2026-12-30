<script lang="ts">
  /**
   * The project, a click away: a small GitHub mark in the bottom-right corner, for anyone
   * who wants to see who makes Hydrawn, report something or join in. Quiet on purpose — a
   * muted glyph with no frame, above the name chip, out of the way of the drawing — and
   * full strength only under the pointer or the keyboard.
   *
   * The mark is GitHub's Octicon `mark-github` (MIT).
   */
  let { href }: { href: string } = $props();
</script>

<!-- Spread: an address outside the app, which no-navigation-without-resolve cannot tell
     from a route without resolve(). -->
<a
  class="github"
  {...{ href }}
  target="_blank"
  rel="noopener noreferrer"
  aria-label="Hydrawn on GitHub"
  title="Hydrawn on GitHub — see the code, report an issue, join in"
>
  <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
    <path
      fill="currentColor"
      d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
    />
  </svg>
</a>

<style>
  .github {
    position: absolute;
    right: 22px;
    bottom: calc(64px + var(--chrome-bottom, 0px));
    z-index: 5;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    color: var(--muted, #868e96);
    opacity: 0.55;
    transition:
      opacity 0.15s ease,
      background-color 0.15s ease;
  }

  .github:hover,
  .github:focus-visible {
    opacity: 1;
    color: var(--ink, #1e1e1e);
    background: var(--bg-hover, rgb(0 0 0 / 6%));
  }

  .github:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .github {
      transition: none;
    }
  }
</style>
