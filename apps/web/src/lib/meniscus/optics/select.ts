import { live } from "./live/index.ts";
import { frost } from "./snapshot/index.ts";

// Caveat: spoofed user agents can select an unsupported SVG backdrop path.
// iOS browsers use WebKit regardless of the brand in their user agent.
export function bends(ua: string) {
  return /(?:Chrome|Chromium|HeadlessChrome|Edg)\//.test(ua) && !/iPhone|iPad|iPod/.test(ua);
}

export function selectBackend(ua: string) {
  return bends(ua) ? live : frost;
}
