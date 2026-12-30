/**
 * Every word the `/bench` page shows, in one place, so a translation can take them all
 * at once. Nothing here is logic: a row's name, a button, a sentence.
 */
export const BENCH_WORDS = {
  title: "What this device can do",
  lead: "Two things: what this browser has for recording and exporting a video, and how fast this device draws. Nothing leaves this page.",
  means: "A video made here",
  can: "This browser",
  asking: "Asking this browser what it can make…",
  yes: "yes",
  no: "no",
  unknown: "cannot tell",
  speed: "This device",
  measure: "Measure this device",
  measuring: "Measuring…",
  again: "Measure again",
  took: "It takes about half a minute and the page is busy meanwhile.",
  failed: "The measurement stopped:",
  copy: "Copy the results",
  copied: "Copied",
  rows: {
    videoWebm: "Video for WebM (VP9 or VP8)",
    videoH264: "Video for MP4 (H.264)",
    audioOpus: "Sound for WebM (Opus)",
    audioAac: "Sound for MP4 (AAC)",
    recordMp4: "Live recording as MP4",
    recordWebm: "Live recording as WebM",
    recordVoiceOpus: "Voice recording (Opus)",
    recordVoiceMp4: "Voice recording (MP4 audio)",
    wakeLock: "Keeps the screen on during an export",
    persistent: "Keeps what is stored here safe from clean-ups",
    idle: "Tells the page when it is idle",
    screen: "Screen",
    cores: "Processor threads",
    memory: "Memory",
    browser: "Browser",
  },
  results: {
    shapes: "5,000 shapes on screen, moved and zoomed",
    decode: "84 pictures made ready",
    play: "Six scenes of pictures played",
    thumbnail: "The gallery's small picture",
    export: "Three seconds of video exported",
    noEncoder: "This browser has no video encoder: nothing to measure.",
  },
} as const;

/** What the figures mean, a sentence for each way one can come out (`answers.ts`). */
export interface BenchAnswers {
  file: Record<"mp4" | "webm" | "recorded" | "none", string>;
  voice: Record<"records" | "brings", string>;
  moved: Record<"good" | "fair" | "poor", string>;
  ready: Record<"good" | "fair" | "poor", string>;
  thumbnail: Record<"good" | "fair" | "poor", string>;
  played: Record<"good" | "fair" | "poor", string>;
  exported: Record<"good" | "fair" | "poor", string>;
}

export const BENCH_ANSWERS_EN: BenchAnswers = {
  file: {
    mp4: "Download gives you an MP4 with your voice in it: what phones, chat apps and video sites take.",
    webm: "Download gives you a WebM with your voice in it. Computers, Android and YouTube play it; an iPhone and some chat apps may not.",
    recorded:
      "Download cannot put your voice in its file here. Recording the video can: it plays once from start to end, and the file has your voice in it.",
    none: "No video with your voice in it can be made here. Open the drawing in Chrome, Edge or Safari on a computer for that.",
  },
  voice: {
    records: "You can record your voice here, scene by scene.",
    brings: "This browser cannot record your voice. You can bring in a sound file instead.",
  },
  moved: {
    good: "Smooth: a very full board moves with your hand.",
    fair: "A very full board moves in small jumps here. An ordinary one is smooth.",
    poor: "A very full board is slow here. Keep a drawing to fewer shapes, or draw it on another device.",
  },
  ready: {
    good: "Good: pictures are got ready without the page stopping.",
    fair: "The page may hesitate for a moment as a board of many pictures opens.",
    poor: "The page stops for a moment as a board of many pictures opens. Wait for it before you play.",
  },
  thumbnail: {
    good: "Good: you will not notice it being made.",
    fair: "You may feel the page hesitate, a few seconds after a heavy board opens.",
    poor: "The page stops for a moment, a few seconds after a heavy board opens.",
  },
  played: {
    good: "Good: a film plays here as it was made.",
    fair: "A film of many pictures may stutter a little as it plays here. The file you download does not.",
    poor: "A film of many pictures does not play smoothly here. The file you download does: its pictures are drawn one by one.",
  },
  exported: {
    good: "Quick: a video is made in less time than it lasts.",
    fair: "Fine: making a video takes a few times as long as it lasts. Keep the tab in front meanwhile.",
    poor: "Slow: a long video takes many minutes to make here. Try the smaller size, or another device.",
  },
};

export const BENCH_ANSWERS_FR: BenchAnswers = {
  file: {
    mp4: "Télécharger vous donne un MP4 avec votre voix : ce que prennent les téléphones, les messageries et les sites de vidéo.",
    webm: "Télécharger vous donne un WebM avec votre voix. Les ordinateurs, Android et YouTube le lisent ; un iPhone et certaines messageries peut-être pas.",
    recorded:
      "Télécharger ne peut pas mettre votre voix dans son fichier ici. Enregistrer la vidéo le peut : elle se joue une fois du début à la fin, et le fichier a votre voix.",
    none: "Aucune vidéo avec votre voix ne peut être faite ici. Pour cela, ouvrez le dessin dans Chrome, Edge ou Safari sur un ordinateur.",
  },
  voice: {
    records: "Vous pouvez enregistrer votre voix ici, scène par scène.",
    brings:
      "Ce navigateur ne peut pas enregistrer votre voix. Vous pouvez importer un fichier son à la place.",
  },
  moved: {
    good: "Fluide : un tableau très rempli suit votre main.",
    fair: "Un tableau très rempli avance par petits sauts ici. Un tableau ordinaire est fluide.",
    poor: "Un tableau très rempli est lent ici. Mettez moins de formes, ou dessinez sur un autre appareil.",
  },
  ready: {
    good: "Bien : les images sont préparées sans que la page s'arrête.",
    fair: "La page peut hésiter un instant quand un tableau de nombreuses images s'ouvre.",
    poor: "La page s'arrête un instant quand un tableau de nombreuses images s'ouvre. Attendez-la avant de lancer la lecture.",
  },
  thumbnail: {
    good: "Bien : vous ne remarquerez pas sa fabrication.",
    fair: "Vous sentirez peut-être la page hésiter, quelques secondes après l'ouverture d'un tableau lourd.",
    poor: "La page s'arrête un instant, quelques secondes après l'ouverture d'un tableau lourd.",
  },
  played: {
    good: "Bien : un film se joue ici comme il a été fait.",
    fair: "Un film de nombreuses images peut saccader un peu en se jouant ici. Le fichier téléchargé, non.",
    poor: "Un film de nombreuses images n'est pas fluide ici. Le fichier téléchargé l'est : ses images sont dessinées une à une.",
  },
  exported: {
    good: "Rapide : une vidéo est faite en moins de temps qu'elle ne dure.",
    fair: "Correct : faire une vidéo prend quelques fois sa durée. Gardez l'onglet au premier plan pendant ce temps.",
    poor: "Lent : une longue vidéo prend de nombreuses minutes ici. Essayez la plus petite taille, ou un autre appareil.",
  },
};

/** The words the page shows: English, until the language switch is built. */
export const BENCH_ANSWERS: BenchAnswers = BENCH_ANSWERS_EN;
