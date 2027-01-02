# Draw with your AI

`CLAUDE.md` points here. **There is no AI in this app**, and there cannot be one: a model
needs a paid key, a key cannot be hidden in a page, and the public build has no server to
hide it on (`mode.ts`). So a person uses the AI of their choice, wherever they like, and the
app does the two things on its side: it tells the AI what to answer with, and it places the
answer.

**No oracle.** Excalidraw's text-to-diagram calls Excalidraw's own server
(`TTDDialog/TextToDiagram.tsx@1118751f`). This is a fresh design.

## What a person does

1. Opens **Draw with your AI…** from the main menu or the palette (`DrawAiModal.svelte`).
2. Copies the prompt and gives it to any AI, in a browser tab or a terminal, with what they
   want drawn.
3. Pastes the answer back. What Insert will place is drawn beside it as it is pasted.
4. Presses Insert. The drawing lands in the middle of the view, as one step of undo.

Nothing typed or pasted in the dialog leaves the browser.

## Which module owns what

| what                                                       | where                         |
| ---------------------------------------------------------- | ----------------------------- |
| the prompt, and the terminal agents the dialog introduces  | `ai/prompt.ts`                |
| the guide an AI reads, served beside the app               | `apps/web/static/ai-guide.md` |
| what a reply _is_: Mermaid, a sketch, a scene, or why not  | `ai/reply.ts`                 |
| a reply as elements                                        | `ai/place.ts`                 |
| the conversion of a sketch's shapes — the Mermaid import's | `mermaid/skeleton.ts`         |
| placing, text layout, arrow routing                        | the engine: `insertScenes`    |

## The sketch format is the Mermaid import's skeleton

A sketch is `{"type": "hydrawn-sketch", "elements": [...]}`: shapes with a `label`, arrows
whose `start` and `end` name the shape they leave and reach, frames listing their
`children`. It is not a new format. It is the element skeleton
`@excalidraw/mermaid-to-excalidraw` emits and `skeletonToElements` already converts, which is
also what Excalidraw's `convertToExcalidrawElements` takes.

That is why an AI writes it well. It has no text to measure, no ids to keep in step between a
shape and its label, no versions or seeds to invent, and no arrow geometry: the engine lays
every label out in the board's fonts and routes every bound arrow.

`place.ts` changes one thing. `skeletonToElements` puts each frame under everything before
it, so three frames come out third, second, first, and a frame nobody placed on the path is
presented in array order (`docs/reference/presentation.md`). A sketch's scenes are put back
in the order it lists them.

A whole document (`{"type": "osidraw", …}`) is placed the same way, and a frame of it that says
its `pathStep` plays there: Insert is `engine.insertScenes`, the connected AI's `add_scenes`
(`docs/reference/ai-connect.md` › "Where a scene plays"). That is how a film of more shapes
than one answer holds is added in several, in any order. Unlike that tool, the dialog refuses
no field it does not know: what the engine does not read is dropped.

## The reader is forgiving, and says why when it is not

`readAiReply` takes the whole reply an assistant wrote — prose, fence and all — and reads the
largest code block in it. It refuses in a sentence a person can paste back to the AI: cut-off
JSON, prose with no drawing, an entry with no `type`. `e2e/aiDraw.spec.ts` holds the dialog
to showing that sentence and placing nothing.

## The guide and the prompt cannot drift from the reader

`ai/prompt.test.ts` runs every example in `static/ai-guide.md`, and every inline example in
the prompt, through the reader and the contract's element schema. A format the guide
describes and the reader does not take is a failing test.

## Known limits

- **A sketch holds shapes, text, arrows, lines, freehand strokes and frames.** No
  pictures: an AI describes those, and the person adds them on top. A stroke is a
  `freedraw` with its `points` (`mermaid/skeleton.ts`), the same in a pasted sketch and in
  the link's `add_elements`. It may say how hard each point was pressed (`pressures`, one
  for each point, 0 to 1) and is then as wide as that with round ends — every one 1 is a
  marker's line (`docs/reference/drawing.md` › "A stroke carries its own width"). A pasted
  sketch whose `pressures` are not one number for each point is drawn as a stroke with
  none; the link's tool refuses it and says which.
- **A frame is sized around its children.** A position or a size given to a frame is ignored.
- **The terminal agents listed are a convenience.** Their package names and commands were
  read off the npm registry on 28 December 2026; each row links to its package's page.
- **An AI drawing live from a terminal is the other entry**, "Connect your AI…": a bridge
  the person's AI client runs, sealed to the open tab, with tools that read the board, draw
  on it and look at the result (`docs/reference/ai-connect.md`). Its `add_elements` takes
  the same skeleton a sketch is made of, less frames.
