import { FORMAT } from "@drawnosaurus/contract";
import * as api from "../api/client.ts";
import type { BoardStore } from "./types.ts";

/**
 * The Docker build's store: each operation is the matching API call. A save says which
 * build it comes from, and the API refuses one older than the board's last (`older_app`).
 * Said here and not in the client, which the osionos build shares: its bridge is another
 * service, and nothing says it takes a key it was not told of.
 */
export const serverStore: BoardStore = {
  list: api.listBoards,
  create: api.createBoard,
  get: api.getBoard,
  patchElements: (slug, patch) => {
    const numbered = { ...patch, format: FORMAT };
    return api.patchElements(slug, numbered);
  },
  replace: (slug, scene, rev) => {
    const numbered = { ...scene, format: FORMAT };
    return api.replaceBoard(slug, numbered, rev);
  },
  remove: api.deleteBoard,
  rename: api.renameBoard,
  putThumbnail: api.putThumbnail,
  thumbnail: async (slug, version) => api.thumbnailUrl(slug, version),
};
