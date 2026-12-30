/**
 * Which of two languages the interface is written in: English, until there is a switch.
 *
 * One place, so that the switch has one place to go. A browser test may ask for the French
 * before the page loads (`window.__words = "fr"`), to look at rows no person can see yet:
 * in development only, and folded away from what is built, as `__drawEngine` is.
 */
export function wordsFor<Words>(english: Words, french: Words): Words {
  if (!import.meta.env.DEV || typeof window === "undefined") return english;
  return (window as { __words?: string }).__words === "fr" ? french : english;
}
