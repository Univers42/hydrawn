import { SKETCH_TYPE } from "./reply.ts";

/**
 * The prompt a person copies to the AI of their choice, and the terminal agents the dialog
 * knows how to introduce.
 *
 * The prompt carries the whole format, not only a link to it: an AI in a chat window often
 * cannot open a URL, and one that can is told where the longer guide is
 * (`static/ai-guide.md`). `prompt.test.ts` holds the two to the same format, so the short
 * one cannot come to describe something the reader (`reply.ts`) does not accept.
 */

/** The guide's file under `static/`, which the host page serves and hands the address of. */
export const GUIDE_PATH = "/ai-guide.md";

/** `guideUrl` is null where the board is mounted in a page that serves no guide. */
export function aiPrompt(guideUrl: string | null): string {
  const guide = guideUrl ? `\nIf you can open links, read the full guide first: ${guideUrl}` : "";
  return `You are drawing on Hydrawn, a hand-drawn style whiteboard. I will paste your answer into it.${guide}

Answer with ONE code block and nothing else. Use one of two formats.

A) A Mermaid diagram (flowchart, sequenceDiagram, classDiagram, erDiagram, stateDiagram-v2).
   Best for diagrams with many connected boxes: the layout is done for you.

B) A sketch, in JSON, when you want to place things yourself:
{"type":"${SKETCH_TYPE}","elements":[ ... ]}

Sketch elements:
- Shapes: {"type":"rectangle","id":"a","x":0,"y":0,"width":220,"height":110,"label":{"text":"Hello"},"backgroundColor":"#a5d8ff"}
  "type" is "rectangle", "ellipse" or "diamond". The label is centred and wrapped for you.
- Text on its own: {"type":"text","x":0,"y":0,"text":"A title","fontSize":36}
- Arrows and lines: {"type":"arrow","start":{"id":"a"},"end":{"id":"b"},"label":{"text":"then"}}
  Name the two shapes. Do not compute points: the arrow is routed between them.
- Scenes, for a video or a presentation: {"type":"frame","name":"1. Intro","children":["a","b"]}
  List scenes in the order they should play. A scene is sized around its children.

Rules:
- x grows to the right and y grows down, in pixels. One scene is comfortable at about 1280 by 720.
- Put each scene's shapes about 1600 apart from the next scene's, so scenes do not overlap.
- Colours are hex. Soft fills: #ffc9c9 #b2f2bb #a5d8ff #ffec99 #d0bfff. Ink: #1e1e1e.
- Give every shape you refer to a short unique "id". Use only the fields shown here.
- Keep labels short: a few words each.

What I want you to draw:
`;
}

export interface TerminalAgent {
  name: string;
  /** The one line that installs it. */
  install: string;
  /** The one word that starts it. */
  run: string;
  /** The package's page, for when the line above has changed. */
  docs: string;
}

/**
 * Terminal agents, in no order of preference: any of them, or any other, will do — the
 * prompt is the same. Each package name and the command it installs were read off the npm
 * registry on 28 December 2026 (`npm view <package> bin`). A command in an app goes stale
 * the day its tool is renamed, so each row links to the package's own page.
 */
export const TERMINAL_AGENTS: readonly TerminalAgent[] = [
  {
    name: "Claude Code",
    install: "npm install -g @anthropic-ai/claude-code",
    run: "claude",
    docs: "https://www.npmjs.com/package/@anthropic-ai/claude-code",
  },
  {
    name: "Codex",
    install: "npm install -g @openai/codex",
    run: "codex",
    docs: "https://www.npmjs.com/package/@openai/codex",
  },
  {
    name: "Gemini CLI",
    install: "npm install -g @google/gemini-cli",
    run: "gemini",
    docs: "https://www.npmjs.com/package/@google/gemini-cli",
  },
];
