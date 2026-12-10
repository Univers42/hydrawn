<script lang="ts">
  /**
   * What an empty board says to someone who has just arrived: grey, hand-written hints
   * with arrows at the tools, the menu and help, and a few words on how to start in the
   * middle. Excalidraw's welcome screen (`welcome-screen/WelcomeScreen.Hints.tsx@1118751f`,
   * `WelcomeScreen.scss@1118751f`, the arrows `icons.tsx@1118751f:222-300`, the words
   * `locales/en.json@1118751f:611-616`), placed for this board's chrome: help is the "?" at
   * the top right here, not at the bottom.
   *
   * When it shows is `welcomeHints.ts`. It takes no clicks: everything under it is the
   * board, and drawing there is what makes it go.
   */
  let {
    phone = false,
    collaboration = false,
  }: {
    /** On a phone only the words in the middle: the bars the arrows point at are elsewhere. */
    phone?: boolean;
    /** Whether the board can be shared, so saying so is true. */
    collaboration?: boolean;
  } = $props();
</script>

<div class="welcome" aria-hidden="true" data-testid="welcome">
  {#if !phone}
    <div class="hint hint--menu">
      <svg viewBox="0 0 41 94" width="41" height="94" fill="none">
        <path
          d="M38.5 83.5c-14-2-17.833-10.473-21-22.5C14.333 48.984 12 22 12 12.5"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
        <path d="m12.005 10.478 7.905 14.423L6 25.75l6.005-15.273Z" fill="currentColor" />
      </svg>
      <span>Export, preferences, and more...</span>
    </div>

    <div class="hint hint--toolbar">
      <span>Pick a tool &amp; start drawing!</span>
      <svg viewBox="0 0 38 78" width="38" height="78" fill="none">
        <path
          d="M1 77c14-2 31.833-11.973 35-24 3.167-12.016-6-35-9.5-43.5"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
        <path d="m24.165 1.093-2.132 16.309 13.27-4.258-11.138-12.05Z" fill="currentColor" />
      </svg>
    </div>

    <div class="hint hint--help">
      <span>Shortcuts &amp; help</span>
      <svg viewBox="0 0 41 94" width="41" height="94" fill="none">
        <path
          d="M38.5 83.5c-14-2-17.833-10.473-21-22.5C14.333 48.984 12 22 12 12.5"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
        <path d="m12.005 10.478 7.905 14.423L6 25.75l6.005-15.273Z" fill="currentColor" />
      </svg>
    </div>
  {/if}

  <div class="center">
    <p class="wordmark">Hydrawn</p>
    <ul class="tips">
      <li>Pick a tool, then drag on the board</li>
      <li>Double-click anywhere to write</li>
      <li>Scroll to move around, Ctrl/⌘ + scroll to zoom</li>
      {#if collaboration}
        <li>Share to draw together, live</li>
      {/if}
    </ul>
  </div>
</div>

<style>
  .welcome {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    font-family: "Excalifont", "Comic Sans MS", cursive;
    color: #b8b8b8;
    user-select: none;
  }

  :global(.dark) .welcome {
    color: #7a7a7a;
  }

  .hint {
    position: absolute;
    display: flex;
    gap: 0.5rem;
    font-size: 1rem;
    line-height: 1.3;
  }

  .hint--menu {
    top: 60px;
    left: 26px;
    align-items: flex-end;
    width: 320px;
  }

  .hint--toolbar {
    top: 74px;
    left: 50%;
    transform: translateX(-50%);
    align-items: baseline;
  }

  .hint--toolbar span {
    width: 120px;
    position: relative;
    top: -0.5rem;
    text-align: right;
  }

  .hint--help {
    top: 60px;
    right: 14px;
    align-items: flex-end;
  }

  .hint--help svg {
    transform: scaleX(-1);
  }

  .center {
    position: absolute;
    inset: 1rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1.25rem;
    text-align: center;
  }

  .wordmark {
    margin: 0;
    font-size: 2.25rem;
  }

  .tips {
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 1.125rem;
    line-height: 1.7;
  }

  /* The oracle's own cut-offs (`WelcomeScreen.scss@1118751f`): too short a window and the
     arrows run into the words in the middle; too narrow and they run into the toolbar. */
  @media (max-height: 780px) {
    .hint {
      display: none;
    }
  }

  @media (max-width: 1024px) {
    .hint--menu,
    .hint--help {
      display: none;
    }
  }
</style>
