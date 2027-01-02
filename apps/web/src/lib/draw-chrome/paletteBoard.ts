/**
 * What "Find a command…" is given of a board: which of the film's commands there is
 * anything for, and where the places of the panel and of the menu are on the page
 * (`paletteMore.ts` has the commands, `panelPlaces.ts` the rows).
 *
 * `DrawSurface.svelte` hands over what it can do; what that comes to is worked out here.
 */
import type { PaletteMore } from "./paletteMore.ts";
import type { PanelPlace, PlaceFacts } from "./panelPlaces.ts";
import { focusWhenThere, panelPlaces } from "./panelPlaces.ts";

export interface BoardFacts extends PlaceFacts {
  /** The board has a scene, and which one is meant: the selection's, or the one in view. */
  scenes: boolean;
  sceneNow: string | null;
  canRecord: boolean;
  /** That scene is turned over to what is said. */
  sceneTurned: boolean;
  /** So is every scene there is. */
  scenesTurned: boolean;
}

export interface BoardActions {
  playScene: () => void;
  playVideo: () => void;
  step: (by: 1 | -1) => void;
  turnScene: () => void;
  turnScenes: () => void;
  goTo: (place: PanelPlace) => void;
}

/** One button of one scene's row in the Voice section (`SceneVoiceRow.svelte`). */
const voiceButton = (frameId: string | null, take: "record" | "bring"): PanelPlace => ({
  id: take,
  name: take,
  section: "voice",
  control: `${frameId === null ? "" : `[data-scene="${CSS.escape(frameId)}"] `}[data-take="${take}"]`,
});

export function boardPalette(
  facts: BoardFacts,
  act: BoardActions,
  rest: Pick<PaletteMore, "animate" | "menu" | "presentation">,
): PaletteMore {
  const { scenes, sceneNow } = facts;
  const voice = scenes && facts.board.includes("voice");
  const only = (when: boolean, run: () => void): (() => void) | null => (when ? run : null);
  return {
    ...rest,
    film: {
      playScene: only(sceneNow !== null, act.playScene),
      playVideo: only(scenes, act.playVideo),
      before: only(scenes, () => act.step(-1)),
      next: only(scenes, () => act.step(1)),
      turnScene: only(sceneNow !== null, act.turnScene),
      sceneTurned: facts.sceneTurned,
      turnScenes: only(scenes, act.turnScenes),
      scenesTurned: facts.scenesTurned,
      // To the button, and no further: a microphone is not turned on by a list.
      record: only(voice && facts.canRecord, () => act.goTo(voiceButton(sceneNow, "record"))),
      bringIn: only(voice, () => act.goTo(voiceButton(sceneNow, "bring"))),
      download: only(scenes && facts.board.includes("video"), () =>
        act.goTo({
          id: "download",
          name: "download",
          section: "video",
          control: "[data-film='download']",
        }),
      ),
    },
    places: panelPlaces(facts),
    goTo: act.goTo,
  };
}

/** Gives the keys to a row of the main menu, which is being opened. */
export function goToMenu(root: ParentNode, ...labels: readonly string[]): void {
  focusWhenThere(() => {
    for (const label of labels) {
      const row = root.querySelector<HTMLElement>(`.main-menu [aria-label="${label}"]`);
      const control = row?.matches("button")
        ? row
        : row?.querySelector<HTMLElement>('[aria-checked="true"], button');
      if (control) return control;
    }
    return null;
  });
}

/**
 * Follows a link as if it had been pressed on the page, so that leaving the board saves it
 * first (`beforeNavigate`), and another site opens beside it.
 */
export function followLink(root: HTMLElement, href: string, beside = false): void {
  const link = document.createElement("a");
  link.href = href;
  if (beside) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  root.append(link);
  link.click();
  link.remove();
}
