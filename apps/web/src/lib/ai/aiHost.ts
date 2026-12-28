/**
 * Everything "Connect your AI" needs of the page, behind one import: the link, the tools,
 * and the board they run on. `DrawSurface` loads this the first time the dialog is
 * opened, so a board whose owner never connects an AI carries none of it — and opens no
 * socket for it (`aiLink.ts`: off until turned on).
 */
import { engineBoard, type BoardDeps } from "./aiBoard.ts";
import { AiLink, type AiLinkState } from "./aiLink.ts";
import { runTool } from "./aiTools.ts";

export interface AiHostDeps {
  /** The relay, as an absolute websocket URL. */
  relay: string;
  board: BoardDeps;
  onState(state: AiLinkState): void;
}

/** This browser's store, or null where there is none to use (private browsing, a frame). */
function store(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function startAiHost(deps: AiHostDeps): AiLink {
  const board = engineBoard(deps.board);
  return new AiLink({
    relay: deps.relay,
    storage: store(),
    run: (tool, args) => runTool(board, tool, args),
    onState: deps.onState,
  });
}
