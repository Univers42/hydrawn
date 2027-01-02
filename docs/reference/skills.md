# Skills from Hydrawn

The gallery has a section, **Skills from Hydrawn**, under the Stories: five skills a person
gives the AI they already use, so that it directs, draws and animates on a board the way a
studio does. Hydrawn has no AI of its own (`docs/reference/ai-connect.md`), so what it offers
is what to tell one.

## Where they live

In a repository of their own, [univers42/skills-hydrawn](https://github.com/univers42/skills-hydrawn),
in the open Agent Skills layout (a `SKILL.md`, with `references/` and `scripts/` beside it)
that Claude, Codex, Gemini and others read. The app has **no copy** of them: it has five names,
five pictures, and the addresses. So a skill is corrected there and is corrected for everybody,
without a release of the app. What the app depends on is small, and must stay true there:

- `skills/<id>/SKILL.md` on `main`, for the five ids in `lib/skills/index.ts`;
- a heading "Without a computer to run scripts on" in each `references/hydrawn.md`;
- the plugin `hydrawn-studio` in the marketplace `skills-hydrawn`, which the install lines name.

The scripts there write the same `.osidraw` document `static/ai-guide.md` describes. Their
checker has a copy of the limits in `packages/contract/src/element.ts`: **when a field or a
limit of an element changes, that library is to be told**, or an AI will be sure of a film the
app refuses.

## The section

| file                               | what it has                                                   |
| ---------------------------------- | ------------------------------------------------------------- |
| `lib/skills/index.ts`              | the five, the prompt (`skillPrompt`), the addresses, installs |
| `lib/gallery/SkillsSection.svelte` | the cards, the wish, the copy button                          |
| `static/skills/<id>.webp`          | 480 by 270, under 40 KB, loaded when it is scrolled to        |

- **The prompt works for both kinds of AI.** One that can run commands is told to clone the
  library and hand back a file; one that only chats is told where to read and to answer in one
  block. Both end in "Draw with your AI", the same door as everything an AI sends here. An AI
  that cannot open a link is told to say so, and not to pretend it has read it.
- **What is typed stays in the browser.** It goes to the clipboard and nowhere else. Where the
  clipboard is closed, the prompt is shown, selected, to copy by hand.
- `gallery#skills` is an address: "Draw with your AI" links to it, and the page scrolls there
  once the drawings above have come in, or the section would move away under the reader.

Every picture is a frame of something made with the skills. "The last light", among the
Stories, is the library's own example film (`examples/lighthouse/`), whole.

Tests: `lib/skills/index.test.ts`, `e2e/public/skills.spec.ts`.
