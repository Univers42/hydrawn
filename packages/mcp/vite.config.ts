import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import pkg from "./package.json" with { type: "json" };

/** What a person sees first when they open the file they were asked to run. */
const BANNER = `// Hydrawn bridge ${pkg.version}
// Connects an AI client that speaks MCP to a Hydrawn board open in your browser, through
// a channel only the two can read. Started by the AI client; \`node hydrawn-mcp.mjs --help\`.
// Source: packages/mcp and packages/ai-link in https://github.com/Univers42/hydrawn
`;

/**
 * The bridge as one file, into the web app's static folder: the public site serves it at
 * `/connect/hydrawn-mcp.mjs`, which is where the "Connect your AI" dialog tells people to
 * fetch it from. Not minified — it is a program people are asked to run, and they can
 * read it first.
 */
export default defineConfig({
  plugins: [
    {
      // Written onto the chunk: library mode builds its own output options and drops a
      // `banner` set on `rollupOptions.output`.
      name: "hydrawn-bridge-banner",
      generateBundle(_options, bundle) {
        for (const file of Object.values(bundle)) {
          if (file.type === "chunk") file.code = BANNER + file.code;
        }
      },
    },
  ],
  build: {
    lib: {
      entry: fileURLToPath(new URL("./src/bridge.ts", import.meta.url)),
      formats: ["es"],
      fileName: () => "hydrawn-mcp.mjs",
    },
    outDir: fileURLToPath(new URL("../../apps/web/static/connect", import.meta.url)),
    emptyOutDir: true,
    target: "node22",
    minify: false,
    rollupOptions: { external: [/^node:/] },
  },
});
