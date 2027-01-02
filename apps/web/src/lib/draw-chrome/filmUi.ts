import { getContext, type Snippet } from "svelte";
import type { Film, FilmName } from "./films.ts";

export const FILM_UI = Symbol("presentations");
export interface FilmUI {
  inline: Snippet | undefined;
  list: Film[];
  chip: Film | undefined;
  open: boolean;
  more: boolean;
  meant: { ids: string[]; own: boolean };
  names: FilmName[];
  openMenu: (use: "choose" | "put", at?: DOMRect | null) => void;
  put: (name: FilmName) => void;
}
export const filmControls = () => getContext<FilmUI | undefined>(FILM_UI);
