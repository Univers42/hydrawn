import { sveltekit } from "@sveltejs/kit/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import { FORMAT } from "@drawnosaurus/contract";
import { storeDevMiddleware } from "@drawnosaurus/store/devMiddleware";

/**
 * The engine alias itself lives in svelte.config.js (kit.alias) so it is declared
 * once for both Vite and tsc. What is still needed here: the engine sits OUTSIDE
 * this project's root, and Vite's dev server refuses to serve files from outside the
 * root unless they are allow-listed — so dev would 403 on the WASM glue without this.
 */
const engineSrc = fileURLToPath(new URL("../../engine/src", import.meta.url));
const enginePkg = fileURLToPath(new URL("../../engine/pkg", import.meta.url));

const apiTarget = process.env.API_PROXY_TARGET ?? "http://127.0.0.1:4000";
const realtimeTarget = process.env.REALTIME_PROXY_TARGET ?? "http://127.0.0.1:4402";

/**
 * Watch by polling instead of by inotify.
 *
 * The dev server runs in a container against a bind-mounted working copy, and this
 * checkout lives on a network filesystem. inotify events do not cross either boundary
 * reliably, so Vite never learns a file changed: it keeps serving whatever it compiled
 * at startup and looks, from the browser, exactly like code that was never written.
 * That failure is silent and survives every rebuild, which makes it expensive — you end
 * up doubting the change rather than the watcher.
 *
 * Polling costs a little CPU, so it is opt-in and `make dev` opts in. Running Vite
 * directly on a local disk needs none of it.
 */
const usePolling = process.env.VITE_USE_POLLING === "1";

/**
 * "server" is the Docker build (adapter-node, the API behind the gateway); "browser" is
 * the public build (adapter-static, boards in IndexedDB); "osionos" is the build osionos
 * frames (adapter-static, boards behind the osionos bridge). It is build input, so a typo
 * must stop the build rather than quietly produce another one.
 */
const mode = process.env.VITE_HYDRAWN_MODE ?? "server";
if (mode !== "server" && mode !== "browser" && mode !== "osionos") {
  throw new Error(`VITE_HYDRAWN_MODE must be "server", "browser" or "osionos", got "${mode}"`);
}

/**
 * The osionos build is framed by one page and talks to one bridge, both fixed when it is
 * built: the token handshake trusts exactly that parent origin (`host/token.ts`), so an
 * unset one would trust none and every board would fail to open. Missing stops the build.
 */
const hostOrigins = (): Record<string, string> => {
  if (mode !== "osionos") return {};
  const required = ["VITE_HYDRAWN_PARENT_ORIGIN", "VITE_HYDRAWN_API_URL"] as const;
  const values: Record<string, string> = {};
  for (const name of required) {
    const value = process.env[name] ?? "";
    if (!/^https?:\/\/[^/]+(\/[^?#]*)?$/.test(value)) {
      throw new Error(
        `${name} must be an absolute http(s) URL for the osionos build, got "${value}"`,
      );
    }
    // The parent is compared with `MessageEvent.origin`, which never carries a path.
    const folded = name === "VITE_HYDRAWN_PARENT_ORIGIN" ? new URL(value).origin : value;
    values[`import.meta.env.${name}`] = JSON.stringify(folded.replace(/\/$/, ""));
  }
  return values;
};

/**
 * The store's own handlers, over its in-memory database, at the `/store` the Pages
 * Function answers in production (`packages/store/src/devMiddleware.ts`). So `vite dev`,
 * `vite preview` and the browser tests all have a store, and the browser cannot tell
 * them apart from the deployed one.
 *
 * Mounted without a path: a mount path is cut from `req.url`, and the handlers route on
 * the whole of it.
 */
function storeDev(): Plugin {
  return {
    name: "hydrawn-store-dev",
    configureServer(server) {
      server.middlewares.use(storeDevMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(storeDevMiddleware());
    },
  };
}

/**
 * `format.json`: the number of the build the site serves, beside the app, for a tab opened
 * from an earlier one to find that it is behind (`src/lib/reloadGate.ts`). Written from the
 * constant the app itself is built with, so the two cannot disagree. The dev server answers
 * it too, where there is no built file.
 */
function siteFormat(): Plugin {
  const body = `${JSON.stringify({ format: FORMAT })}\n`;
  let server = false;
  return {
    name: "hydrawn-format",
    configResolved(config) {
      server = Boolean(config.build.ssr);
    },
    configureServer({ middlewares }) {
      middlewares.use("/format.json", (_request, response) => {
        response.setHeader("content-type", "application/json");
        response.setHeader("cache-control", "no-store");
        response.end(body);
      });
    },
    generateBundle() {
      // SvelteKit builds the app twice; only the client's files are served.
      if (!server) this.emitFile({ type: "asset", fileName: "format.json", source: body });
    },
  };
}

export default defineConfig({
  // Folded in, so `BROWSER_MODE` (lib/mode.ts) is a constant and the minifier drops the
  // branch that does not apply.
  define: { "import.meta.env.VITE_HYDRAWN_MODE": JSON.stringify(mode), ...hostOrigins() },
  plugins: [sveltekit(), storeDev(), siteFormat()],
  server: {
    fs: { allow: [engineSrc, enginePkg] },
    watch: usePolling ? { usePolling: true, interval: 300 } : undefined,
    proxy: {
      // Same-origin in dev so the browser never needs CORS.
      "/v1": { target: apiTarget, changeOrigin: true, ws: true },
      // Live collab gateway (engine/realtime). Used when PUBLIC_REALTIME_WS_URL is unset.
      "/ws": { target: realtimeTarget, changeOrigin: true, ws: true },
    },
  },
  assetsInclude: ["**/*.wasm"],
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // Instantiates the engine's WASM for the tests, from its bytes: the app's
    // `loadDrawEngine()` fetches a sibling `.wasm`, which node cannot do. Needed since
    // the front's camera maths became a WASM call rather than a TypeScript mirror.
    setupFiles: ["./test/vitest.setup.ts"],
  },
});
