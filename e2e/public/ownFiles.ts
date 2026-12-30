import { statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page, Request } from "@playwright/test";

/**
 * What a page asks for that is not one of the app's own files: nothing, while its drawing was
 * never shared (`nothingLeaves.spec.ts`, and a show in `remote.spec.ts`).
 */

/** The web app on this disk: the spec runs beside the dev server (`playwright.config.ts`). */
const WEB = fileURLToPath(new URL("../../apps/web/", import.meta.url));

/**
 * The number of the build the site serves, which a tab reads to learn that it is older
 * (`lib/reloadGate.ts`). The build writes it beside the app (`vite.config.ts`), so it is
 * one of the app's files with nothing on this disk to match.
 */
export const FORMAT_FILE = "/format.json";

/** The pages of the app these specs open: `/`, and a drawing. Each is the app's one page. */
const PAGE = /^\/(boards\/[a-z0-9]{6,32})?$/;

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/**
 * Whether `request` reads one of the app's own files, as `vite dev` serves them: a page of
 * the app; a module of Vite's own (`/@vite/…`, `/@id/…`, code it names rather than keeps on a
 * path); or a file on this disk — the web app's sources, its `static/` folder and Vite's
 * prebundled dependencies under `apps/web`, or one Vite serves by its absolute path
 * (`/@fs/…`: the engine's package and sources); or `format.json`, asked for with nothing
 * said — no query a number or a name could ride on.
 */
function ownFile(request: Request, origin: string): boolean {
  const url = new URL(request.url());
  if (url.origin !== origin || request.method() !== "GET") return false;
  const path = decodeURIComponent(url.pathname);
  if (request.resourceType() === "document") return PAGE.test(path);
  if (path === FORMAT_FILE) return url.search === "";
  if (/^\/@(vite|id)\//.test(path)) return true;
  if (path.startsWith("/@fs/")) return isFile(path.slice("/@fs".length));
  return isFile(join(WEB, path)) || isFile(join(WEB, "static", path));
}

/**
 * Everything `page` asks for from here on that is not a read of one of the app's own
 * files, and every websocket it opens that is not the dev server's hot reload.
 */
export function watch(
  page: Page,
  baseURL: string | undefined,
): { left: string[]; sockets: string[] } {
  const origin = new URL(baseURL ?? "http://unset").origin;
  const left: string[] = [];
  const sockets: string[] = [];
  page.on("request", (request) => {
    // Read from this page's own memory: never on the network.
    if (/^(data|blob):/.test(request.url())) return;
    if (!ownFile(request, origin)) left.push(`${request.method()} ${request.url()}`);
  });
  page.on("websocket", (socket) => {
    const url = new URL(socket.url());
    // Vite's hot reload, `/?token=…` on the dev server itself. This suite runs `vite dev`
    // (`playwright.config.ts`), whose client opens it whatever the config says
    // (`vite/dist/client/client.mjs`, `transport.connect`); the build that ships has none.
    const hotReload =
      url.host === new URL(origin).host && url.pathname === "/" && url.searchParams.has("token");
    if (!hotReload) sockets.push(socket.url());
  });
  return { left, sockets };
}
