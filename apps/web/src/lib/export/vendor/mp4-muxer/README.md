# mp4-muxer 5.2.2

The MP4 writer the export puts H.264 and AAC in (`../../mp4.ts` is the only thing that calls
it). Copied from <https://github.com/Vanilagy/mp4-muxer> at tag `v5.2.2`, commit
`48cfeb866cae3e0e17d8feb569a4deadb3f0c9d1`, on 2026-12-29: the files of its `src/`, and its
`LICENSE` (MIT, Copyright (c) 2023 Vanilagy). The package is frozen upstream, so it is kept
here as source and is not a dependency.

Not linted, formatted or type-checked here: it is somebody else's. **What was changed**, so
that it can be compared with the original:

- a `// @ts-nocheck` line at the top of each file;
- imports used only as types are marked `type`, which this project's build asks for;
- an **edit list**, which the original does not write: `mediaStart` and `presentedFor` on a
  track and on its options (`muxer.ts`), the `edts` box and the durations that follow from it
  (`box.ts`). An AAC encoder puts some 20 to 50 ms of its own before the first sound, and
  frames that come out of order start late; without the box a player shows both;
- the **roll group** of an AAC track, `sgpd` and `sbgp` (`rollGroup`, `box.ts`), which the
  original does not write either. Without it Apple's players ignore where the edit list
  says the sound starts and assume their own encoder's 2,112 samples.

Every one of the lines of the last two is marked `HYDRAWN`.
