/**
 * Everything "Connect your AI" needs of the page, behind one import: the link, the tools,
 * and the board they run on. `DrawSurface` loads this the first time the dialog is
 * opened, so a board whose owner never connects an AI carries none of it — and opens no
 * socket for it (`aiLink.ts`: off until turned on).
 */
import { engineBoard, type BoardDeps } from "./aiBoard.ts";
import { AiLink, type AiLinkState } from "./aiLink.ts";
import { pointing, type BoardPoint, whileConnected } from "./aiPointer.ts";
import { runTool } from "./aiTools.ts";
import type { RunTool } from "./webTools.ts";

export { AiPointer, type AiCursor } from "./aiPointer.ts";
export {
  persistWebToolsPreference,
  readWebToolsPreference,
  registerWebTools,
  toolManagerOf,
  webToolsSwitch,
  type WebToolsSwitch,
} from "./webTools.ts";

export interface AiHostDeps {
  /** The relay, as an absolute websocket URL. */
  relay: string;
  board: BoardDeps;
  onState(state: AiLinkState): void;
  /** Where on the board the AI just changed something, for its cursor (`aiPointer.ts`). */
  onPoint(at: BoardPoint): void;
}

/** This browser's store, or null where there is none to use (private browsing, a frame). */
function store(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Runs the board's tools on the board `deps` describes, telling `onPoint` where each
 * change lands. The one runner there is: the link's, and the browser's own agent's
 * (`webTools.ts`).
 */
export function boardTools(deps: Pick<AiHostDeps, "board" | "onPoint">): RunTool {
  const board = pointing(engineBoard(deps.board), deps.onPoint);
  return (tool, args) => runTool(board, tool, args);
}

export function startAiHost(deps: AiHostDeps): AiLink {
  // The linked AI's cursor follows it only while it is connected (`whileConnected`).
  const heard = whileConnected(deps.onState, deps.onPoint);
  return new AiLink({
    relay: deps.relay,
    storage: store(),
    run: boardTools({ board: deps.board, onPoint: heard.onPoint }),
    onState: heard.onState,
  });
}
