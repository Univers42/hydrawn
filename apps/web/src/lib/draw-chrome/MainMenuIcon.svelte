<script lang="ts">
  /**
   * The main menu's icon set, transcribed from Excalidraw's own.
   *
   * Their icons are two families with different conventions: a 20x20 set drawn at
   * `stroke-width: 1.25`, and a 24x24 Tabler-derived set at 1.25 or 1.5. Redrawing them
   * by eye gets the weight wrong, which is most of why a menu reads as "not quite right"
   * even when the layout matches — so these are the real paths, and each one keeps the
   * viewBox and stroke weight it was drawn for.
   */
  export type MenuIconName =
    | "folder"
    | "disk"
    | "image"
    | "diagram"
    | "collab"
    | "plug"
    | "help"
    | "trash"
    | "sun"
    | "moon"
    | "system"
    | "play"
    | "route"
    | "spark"
    | "film"
    | "trace"
    | "find"
    | "gallery"
    | "phone"
    | "template"
    | "keyboard"
    | "report";

  let { name }: { name: MenuIconName } = $props();

  /** The 20x20 family: one path, drawn at 1.25. */
  const SMALL: Partial<Record<MenuIconName, string>> = {
    folder:
      "m9.257 6.351.183.183H15.819c.34 0 .727.182 1.051.506.323.323.505.708.505 1.05v5.819c0 .316-.183.7-.52 1.035-.337.338-.723.522-1.037.522H4.182c-.352 0-.74-.181-1.058-.5-.318-.318-.499-.705-.499-1.057V5.182c0-.351.181-.736.5-1.054.32-.321.71-.503 1.057-.503H6.53l2.726 2.726Z",
    disk: "M3.333 14.167v1.666c0 .92.747 1.667 1.667 1.667h10c.92 0 1.667-.746 1.667-1.667v-1.666M5.833 9.167 10 13.333l4.167-4.166M10 3.333v10",
    trash:
      "M3.333 5.833h13.334M8.333 9.167v5M11.667 9.167v5M4.167 5.833l.833 10c0 .92.746 1.667 1.667 1.667h6.666c.92 0 1.667-.746 1.667-1.667l.833-10M7.5 5.833v-2.5c0-.46.373-.833.833-.833h3.334c.46 0 .833.373.833.833v2.5",
    sun: "M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM10 4.167V2.5M14.167 5.833l1.166-1.166M15.833 10H17.5M14.167 14.167l1.166 1.166M10 15.833V17.5M5.833 14.167l-1.166 1.166M5 10H3.333M5.833 5.833 4.667 4.667",
    // Four rounded squares, for "My drawings" — the oracle has no gallery to borrow from.
    gallery:
      "M4.167 3.333h3.333c.46 0 .833.373.833.834V7.5c0 .46-.373.833-.833.833H4.167a.833.833 0 0 1-.834-.833V4.167c0-.46.373-.834.834-.834ZM12.5 3.333h3.333c.46 0 .834.373.834.834V7.5c0 .46-.374.833-.834.833H12.5a.833.833 0 0 1-.833-.833V4.167c0-.46.373-.834.833-.834ZM4.167 11.667h3.333c.46 0 .833.373.833.833v3.333c0 .46-.373.834-.833.834H4.167a.833.833 0 0 1-.834-.834V12.5c0-.46.373-.833.834-.833ZM12.5 11.667h3.333c.46 0 .834.373.834.833v3.333c0 .46-.374.834-.834.834H12.5a.833.833 0 0 1-.833-.834V12.5c0-.46.373-.833.833-.833Z",
    // A glass over a list, for "Find a command…" — the oracle's menu has no such icon.
    find: "M8.75 14.167a5.417 5.417 0 1 0 0-10.834 5.417 5.417 0 0 0 0 10.834ZM12.708 12.708 17.083 17.083",
    moon: "M10 2.5h.328a6.25 6.25 0 0 0 6.6 10.372A7.5 7.5 0 1 1 10 2.493V2.5Z",
  };

  /** The 24x24 family: several subpaths, drawn at 1.25 or 1.5. */
  const LARGE: Partial<Record<MenuIconName, { width: number; paths: string[] }>> = {
    image: {
      width: 1.25,
      paths: [
        "M15 8h.01",
        "M12 20h-5a3 3 0 0 1 -3 -3v-10a3 3 0 0 1 3 -3h10a3 3 0 0 1 3 3v5",
        "M4 15l4 -4c.928 -.893 2.072 -.893 3 0l4 4",
        "M14 14l1 -1c.617 -.593 1.328 -.793 2.009 -.598",
        "M19 16v6",
        "M22 19l-3 3l-3 -3",
      ],
    },
    diagram: {
      width: 1.25,
      paths: [
        "M14 6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
        "M4 6l8 0",
        "M16 6l4 0",
        "M8 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
        "M4 12l2 0",
        "M10 12l10 0",
        "M17 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
        "M4 18l11 0",
        "M19 18l1 0",
      ],
    },
    collab: {
      width: 1.5,
      paths: [
        "M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
        "M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2",
        "M16 3.13a4 4 0 0 1 0 7.75",
        "M21 21v-2a4 4 0 0 0 -3 -3.85",
      ],
    },
    // Tabler's `plug-connected`, the family the rest of this set is from. The oracle has
    // no entry like "Connect your AI", so there is no icon of its own to transcribe.
    plug: {
      width: 1.5,
      paths: [
        "M7 12l5 5l-1.5 1.5a3.536 3.536 0 1 1 -5 -5l1.5 -1.5z",
        "M17 12l-5 -5l1.5 -1.5a3.536 3.536 0 1 1 5 5l-1.5 1.5z",
        "M3 21l2.5 -2.5",
        "M18.5 5.5l2.5 -2.5",
        "M10 11l-2 2",
        "M13 14l-2 2",
      ],
    },
    help: {
      width: 1.5,
      paths: [
        "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0",
        "M12 17v.01",
        "M12 13.5a1.5 1.5 0 0 1 1 -1.5a2.6 2.6 0 1 0 -3 -4",
      ],
    },
    system: {
      width: 1.5,
      paths: [
        "M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-16a1 1 0 0 1-1-1v-10z",
        "M7 20h10M9 16v4M15 16v4",
      ],
    },
    // Tabler's `player-play`, for "Present" — not from the oracle, which has no such
    // feature; picked because it is the shape every presentation tool already uses.
    play: { width: 1.5, paths: ["M7 4v16l13 -8z"] },
    // Ours, for "Draw with your AI…": a four-point star and a smaller one beside it.
    spark: {
      width: 1.5,
      paths: [
        "M10 4l1.8 4.7l4.7 1.8l-4.7 1.8l-1.8 4.7l-1.8 -4.7l-4.7 -1.8l4.7 -1.8z",
        "M18 14l.8 2.2l2.2 .8l-2.2 .8l-.8 2.2l-.8 -2.2l-2.2 -.8l2.2 -.8z",
      ],
    },
    // Ours, for "New video…": a picture with a play mark in it.
    film: {
      width: 1.5,
      paths: [
        "M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z",
        "M10 9v6l5 -3z",
      ],
    },
    // Ours, for "Trace over a picture…": a picture, and the sheet laid over it.
    trace: {
      width: 1.5,
      paths: [
        "M3 7a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2z",
        "M3 14l4 -4l5 5",
        "M20 9v9a2 2 0 0 1 -2 2h-9",
      ],
    },
    // Tabler's `device-mobile`, for the phone that drives a show.
    phone: {
      width: 1.5,
      paths: [
        "M6 5a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-14z",
        "M11 4h2",
        "M12 17v.01",
      ],
    },
    // Tabler's `template`, for "Templates…": a sheet laid out already. It had the picture of
    // "Mermaid to diagram…", and two rows with one picture are told apart by reading both.
    template: {
      width: 1.5,
      paths: [
        "M4 4m0 1a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1z",
        "M4 12m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z",
        "M14 12l6 0",
        "M14 16l6 0",
        "M14 20l6 0",
      ],
    },
    // Tabler's `keyboard`, for "Keyboard shortcuts".
    keyboard: {
      width: 1.5,
      paths: [
        "M2 6m0 2a2 2 0 0 1 2 -2h16a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2z",
        "M6 10l0 .01",
        "M10 10l0 .01",
        "M14 10l0 .01",
        "M18 10l0 .01",
        "M6 14l0 .01",
        "M18 14l0 .01",
        "M10 14l4 .01",
      ],
    },
    // Tabler's `message-report`, for "Report an issue": it shared the question mark of the
    // row above it.
    report: {
      width: 1.5,
      paths: [
        "M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12z",
        "M12 8v3",
        "M12 14v.01",
      ],
    },
    // Tabler's `route`, for "Scenes…", the presentation path: two stops and the way between them.
    route: {
      width: 1.5,
      paths: [
        "M3 19a2 2 0 1 0 4 0a2 2 0 0 0 -4 0",
        "M19 7a2 2 0 1 0 0 -4a2 2 0 0 0 0 4z",
        "M11 19h5.5a3.5 3.5 0 0 0 0 -7h-8a3.5 3.5 0 0 1 0 -7h4.5",
      ],
    },
  };

  const small = $derived(SMALL[name]);
  const large = $derived(LARGE[name]);
</script>

{#if small}
  <svg
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    stroke-width="1.25"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d={small} />
  </svg>
{:else if large}
  <svg
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width={large.width}
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {#each large.paths as d (d)}
      <path {d} />
    {/each}
  </svg>
{/if}

<style>
  /* A rem square, unless what it stands in says otherwise: a phone's menu, for a finger. */
  svg {
    width: var(--menu-icon, 1rem);
    height: var(--menu-icon, 1rem);
    display: block;
    flex: 0 0 auto;
  }
</style>
