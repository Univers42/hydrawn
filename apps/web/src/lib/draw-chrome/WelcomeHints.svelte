<script lang="ts">
  /**
   * What an empty board says to someone who has just arrived: its name and a line about it,
   * set in the chrome's own type in the middle of the paper; the ways to start as rows under
   * them, a key drawn as a key; and a few quiet words under the menu, the tools and help,
   * each on a fine line from what it is about.
   *
   * When it shows is the oracle's rule, and every word is in `welcomeHints.ts`. It takes no
   * clicks: everything under it is the board, and drawing there is what makes it go.
   *
   * Where it lies is what the chrome leaves: under the bars at the top, over the button to
   * the templates (`WelcomeTemplates.svelte`) and whatever stands at the bottom. What that
   * room is too low for is not there at all — never cut, and never over a bar.
   */
  import { onMount } from "svelte";
  import { loadFontFamily } from "./fonts.ts";
  import Icon from "./Icon.svelte";
  import { shortcutLabel } from "./shortcuts.ts";
  import { WELCOME_WORDS as words } from "./welcomeHints.ts";

  let {
    phone = false,
    collaboration = false,
  }: {
    /** On a phone only the middle: the bars the words point at are elsewhere. */
    phone?: boolean;
    /** Whether the board can be shared, so saying so is true. */
    collaboration?: boolean;
  } = $props();

  /** The key that zooms with the wheel, as this machine prints it. */
  const zoomKey = shortcutLabel("CtrlOrCmd");

  /*
    The face a new board's first words are written in, asked for while this is read. The
    welcome was once written in it, and that is what fetched it; set in the chrome's type,
    it fetched nothing, and the first words were laid out in a fallback until the face came
    (`fonts.ts` › `loadFontFamily`: a shape that grew round them keeps the growth). Off the
    first paint, and a face that does not come is no fault of the welcome.
  */
  onMount(() => {
    void loadFontFamily(document.fonts, "Excalifont");
  });
</script>

<div class="welcome" class:phone aria-hidden="true" data-testid="welcome">
  {#if !phone}
    <div class="hint hint--menu"><span>{words.menu}</span></div>
    <div class="hint hint--toolbar"><span>{words.tools}</span></div>
    <div class="hint hint--help"><span>{words.help}</span></div>
  {/if}

  <div class="center">
    <p class="wordmark">Hydrawn</p>
    <p class="tagline">{words.what}</p>
    <ul class="tips">
      <li>
        <span class="glyph"><Icon name="rectangle" size={16} /></span>
        <span>{words.draw}</span>
      </li>
      <li class="by-mouse">
        <span class="glyph"><Icon name="text" size={16} /></span>
        <span>{words.write.mouse}</span>
      </li>
      <li class="by-touch">
        <span class="glyph"><Icon name="text" size={16} /></span>
        <span>{words.write.touch}</span>
      </li>
      <li class="by-mouse">
        <span class="glyph"><Icon name="hand" size={16} /></span>
        <span>{words.move.mouse.before}<kbd>{zoomKey}</kbd>{words.move.mouse.after}</span>
      </li>
      <li class="by-touch">
        <span class="glyph"><Icon name="hand" size={16} /></span>
        <span>{words.move.touch}</span>
      </li>
      {#if collaboration}
        <li>
          <span class="glyph">
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
          </span>
          <span>{words.share}</span>
        </li>
      {/if}
    </ul>
  </div>
</div>

<style>
  /* As large as the board, for the rules below to ask: in somebody else's page the board is
     as low and as narrow as they made it, whatever the window is. */
  .welcome {
    position: absolute;
    inset: 0;
    z-index: 1;
    container-type: size;
    pointer-events: none;
    user-select: none;
    color: var(--ink);
  }

  /*
    The room the chrome leaves in the middle: from under the tool bar, wherever `topBar.ts`
    put it, down to over the button to the templates, and over the timeline when it is open.

    Its three pieces are a column that wraps. One that does not fit under the others goes
    to a second column, which starts where this box ends and is cut off with everything
    past it: so a piece is whole or not there, at any size, in any language, with no
    number to keep in step with the type.
  */
  .center {
    position: absolute;
    top: calc(var(--chrome-toolbar-top, 14px) + var(--h-bar) + 12px);
    bottom: calc(148px + var(--chrome-bottom, 0px));
    left: 16px;
    right: 16px;
    display: flex;
    flex-flow: column wrap;
    justify-content: center;
    align-content: flex-start;
    /* `clip` makes no box that can be rolled: a search of the page for a word of a piece
       that is cut off would roll a `hidden` one sideways, and nothing would roll it back. */
    overflow: hidden;
    overflow: clip;
  }

  /* As wide as the room, each of them: the second column is past its edge. */
  .center > * {
    flex: none;
    box-sizing: border-box;
    width: 100%;
  }

  .wordmark {
    margin: 0;
    font-size: 44px;
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: -0.04em;
    text-align: center;
    color: var(--fg-strong);
  }

  .tagline {
    margin: 8px 0 0;
    font-size: 15px;
    font-weight: 500;
    line-height: 20px;
    text-align: center;
    color: var(--muted);
  }

  /* 420px of rows in the middle of the room, or all of a room narrower than that. */
  .tips {
    margin: 28px 0 0;
    padding: 0 max(0px, calc((100% - 420px) / 2));
    list-style: none;
  }

  .tips li {
    box-sizing: border-box;
    min-height: 44px;
    padding: 4px 0;
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    align-items: center;
    column-gap: 12px;
    font-size: 15px;
    line-height: 20px;
  }

  .tips li + li {
    border-top: 1px solid var(--line);
  }

  .glyph {
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border-radius: var(--r-full);
    background: var(--bg);
  }

  /* A key, as a key (`InspectorRow.svelte`, the tool bar's own). */
  kbd {
    box-sizing: border-box;
    min-width: 22px;
    height: 22px;
    margin: 0 1px;
    padding: 0 5px;
    display: inline-grid;
    place-items: center;
    vertical-align: 1px;
    border: 1px solid var(--keycap-edge);
    border-radius: 5px;
    background: var(--keycap);
    font-family: var(--font-mono);
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    color: var(--muted);
  }

  /* A finger has no wheel and no key to hold: it is told what two fingers do. */
  .tips .by-touch {
    display: none;
  }

  @media (pointer: coarse) {
    .tips .by-mouse {
      display: none;
    }

    .tips .by-touch {
      display: grid;
    }
  }

  /*
    A few words under what they are about: a fine line down from it, a dot where the line
    starts. The menu and help are the round buttons at the two ends of the header, 36px in
    from the edge to their middle; the tools are in the middle of their row.
  */
  .hint {
    position: absolute;
    top: calc(14px + var(--h-bar) + 8px);
    display: grid;
    gap: 6px;
    font-size: 13px;
    font-weight: 500;
    line-height: 16px;
    white-space: nowrap;
    color: var(--muted);
  }

  .hint::before {
    content: "";
    width: 1px;
    height: 18px;
    background: currentColor;
  }

  .hint::after {
    content: "";
    position: absolute;
    top: -2px;
    width: 5px;
    height: 5px;
    border-radius: var(--r-full);
    background: currentColor;
  }

  .hint--menu {
    left: 36px;
    justify-items: start;
  }

  .hint--menu::after {
    left: -2px;
  }

  .hint--menu span {
    margin-left: -8px;
  }

  .hint--toolbar {
    top: calc(var(--chrome-toolbar-top, 14px) + var(--h-bar) + 8px);
    left: 0;
    right: 0;
    width: max-content;
    margin: 0 auto;
    justify-items: center;
  }

  .hint--toolbar::after {
    left: calc(50% - 2.5px);
  }

  .hint--help {
    right: 36px;
    justify-items: end;
  }

  .hint--help::after {
    right: -2px;
  }

  .hint--help span {
    margin-right: -8px;
  }

  /* With the words under the tools there, the middle starts under them. */
  @container (min-height: 701px) {
    .welcome:not(.phone) .center {
      top: calc(var(--chrome-toolbar-top, 14px) + var(--h-bar) + 60px);
    }
  }

  /* Too low a board, and the middle has the room those words would take. */
  @container (max-height: 700px) {
    .hint {
      display: none;
    }
  }

  /* Too narrow a one, and the tool bar is over where the two at the ends would be: it is as
     wide as the row, or in a row of its own under the header. */
  @container (max-width: 1024px) {
    .hint--menu,
    .hint--help {
      display: none;
    }
  }

  :global(.draw-chrome.toolbar-row) .hint--menu,
  :global(.draw-chrome.toolbar-row) .hint--help {
    display: none;
  }

  /*
    No button to the templates on a board this low (`WelcomeTemplates.svelte` › `.start`,
    the same question): the middle has its room, down to the bar in the corner.
  */
  @container (max-height: 560px) or ((max-width: 360px) and (max-height: 630px)) {
    .center {
      bottom: calc(70px + var(--chrome-bottom, 0px));
    }
  }

  /*
    A phone: the header and the chip with her name under it at the top, the dock at the
    bottom (`draw-chrome.css` › `.mobile-dock`) and the button over it, and less of
    everything in between.
  */
  .welcome.phone .center {
    top: calc(max(8px, env(safe-area-inset-top)) + 100px);
    bottom: calc(190px + env(safe-area-inset-bottom));
  }

  @container (max-height: 590px) or ((max-width: 360px) and (max-height: 630px)) {
    .welcome.phone .center {
      bottom: calc(134px + env(safe-area-inset-bottom));
    }
  }

  .welcome.phone .wordmark {
    font-size: 36px;
  }

  .welcome.phone .tagline {
    margin-top: 6px;
    font-size: 14px;
  }

  .welcome.phone .tips {
    margin-top: 20px;
  }

  .welcome.phone .tips li {
    min-height: 40px;
    grid-template-columns: 32px minmax(0, 1fr);
    font-size: 14px;
  }

  .welcome.phone .glyph {
    width: 32px;
    height: 32px;
  }
</style>
