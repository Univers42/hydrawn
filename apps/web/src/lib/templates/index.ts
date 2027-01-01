import type { OsidrawFile } from "@drawnosaurus/contract";
import { feature } from "../host/feature.ts";

/**
 * The templates: boards worth opening, looked at in `TemplateGallery.svelte`
 * (`docs/reference/templates.md`).
 *
 * What is here is what the gallery shows before anything is fetched. A template's scene is
 * asked for when it is chosen (`load`), and its pictures when they come into view, so a
 * hundred of them weigh nothing on somebody who draws a rectangle.
 */

/** The categories, in the order the gallery shows them. One with nothing in it is not shown. */
export const GROUPS = [
  "Software",
  "Flowcharts and maps",
  "Wireframes",
  "Slides and film",
  "Planning and meetings",
  "Ideas and strategy",
  "Teaching and study",
  "Games",
] as const;

export type Group = (typeof GROUPS)[number];

export interface Template {
  /** Also the name of its scene here and of its pictures under `static/templates/`. */
  id: string;
  name: string;
  /** One line, on the card. */
  description: string;
  group: Group;
  useCase: string;
  /** What is on it, for somebody looking at the large picture. */
  board: string;
  /** What of the app it shows. */
  shows: readonly string[];
  /**
   * What else a person may type to find it, in English and in French: what it is and what it is
   * for. A word is found in part, so a plural written here answers to its singular as well.
   */
  words: readonly string[];
  /** It is looked through one frame at a time, and has this many, a picture each. */
  steps?: number;
  /**
   * Every word and line of it stands on a shape with a light fill, so it is read under the dark
   * theme too. Unset, some are black on the bare sheet, and she is told (`darkSheet.ts`).
   */
  ownGround?: true;
  load: () => Promise<OsidrawFile>;
}

/** A scene, kept once it has come and asked for again when it did not. */
function scene(load: () => Promise<{ default: unknown }>): Template["load"] {
  const file = feature(load, "default");
  return async () => (await file()).default as OsidrawFile;
}

const ALL: readonly Template[] = [
  {
    id: "flow-found",
    name: "Flowchart: something is found",
    description: 'From "found on the bus" to back with its owner, or given away after a month.',
    group: "Flowcharts and maps",
    useCase: "flowchart",
    board:
      "Six things to do, three questions and three endings, read along a winding path, with the book it is all written in and a key of the colours.",
    shows: [
      "diamonds and boxes",
      "elbow arrows with Yes and No",
      "document shape",
      "freehand drawings",
    ],
    words: [
      "flowchart",
      "process",
      "decision",
      "diagrammes",
      "organigrammes",
      "logigrammes",
      "schémas",
      "processus",
      "procédures",
      "étapes",
      "décisions",
      "objets trouvés",
      "workflows",
    ],
    load: scene(() => import("./flow-found.osidraw.json")),
  },
  {
    id: "flow-lanes",
    name: "Flowchart in lanes",
    description:
      "Who does what so that a class can go to the museum: teacher, parents, school office and the museum.",
    group: "Flowcharts and maps",
    useCase: "flowchart",
    board:
      "Four lanes side by side, read from top to bottom, with somebody drawn at the head of each. Ten steps go down and across them, one a question with a way back for a reminder. A scale on the left says when: six weeks before, two weeks before, the day.",
    shows: ["lanes from boxes and lines", "elbow arrows", "dashed lines", "stick figures"],
    words: [
      "swimlane",
      "lanes",
      "process",
      "roles",
      "diagrammes",
      "couloirs",
      "logigrammes",
      "schémas",
      "processus",
      "procédures",
      "rôles",
      "organisation",
      "sortie scolaire",
      "école",
      "musée",
      "workflows",
    ],
    load: scene(() => import("./flow-lanes.osidraw.json")),
  },
  {
    id: "arch-services",
    name: "Software architecture",
    description:
      "A weather app for sailors: where the numbers come from, what works them out, and who is told.",
    group: "Software",
    useCase: "software-architecture-diagram",
    board:
      "Three sources on the left, a box that collects, a pipe that keeps everything in order, and what reads from it. On the right a bell, a phone and a harbour's screen. The red path is the alarm, and a dashed line goes round what is ours.",
    shows: [
      "elbow arrows",
      "cylinder and other shapes",
      "labels on arrows",
      "freehand icons",
      "dashed boundary",
    ],
    words: [
      "architecture",
      "system",
      "services",
      "events",
      "backend",
      "diagrammes",
      "schémas",
      "architecture logicielle",
      "systèmes",
      "informatique",
      "météo",
    ],
    load: scene(() => import("./arch-services.osidraw.json")),
  },
  {
    id: "retro-board",
    name: "Look back at the work",
    description: "Three columns of notes after two weeks of work, and who does what next.",
    group: "Planning and meetings",
    useCase: "visual-brainstorming",
    board:
      "Three frames of sticky notes, a colour each: what went well, what was hard, what we will try. Two empty places wait for a note of yours, and three lines say who does what, and by when.",
    shows: ["sticky notes", "frames", "working together live"],
    words: [
      "retro",
      "retrospective",
      "notes",
      "team",
      "rétrospectives",
      "réunions",
      "bilan",
      "équipe",
      "post-it",
      "tableaux",
      "brainstorming",
    ],
    load: scene(() => import("./retro-board.osidraw.json")),
  },
  {
    id: "deck-idea",
    name: "Pitch an idea",
    description:
      "Six slides to change and present: a title, the problem, the idea, how it works, the plan, the ask.",
    group: "Slides and film",
    useCase: "presentations",
    board:
      "Six slides for a cupboard of tools that a whole street shares: a lamp, a queue for the only ladder, the open cupboard, three steps, a line with four dates, and what it costs. Yellow is the only colour.",
    shows: [
      "frames as slides in order",
      "Present",
      "freehand drawing",
      "curved arrows",
      "phone remote",
    ],
    words: [
      "slides",
      "presentation",
      "deck",
      "pitch",
      "diapositives",
      "présentations",
      "exposés",
      "projets",
      "idées",
      "réunions",
      "diaporamas",
      "powerpoint",
    ],
    steps: 6,
    load: scene(() => import("./deck-idea.osidraw.json")),
  },
  {
    id: "storyboard-six",
    name: "Storyboard",
    description:
      "Six scenes of a film, drawn simply, that tell a story by themselves. Present it, press Play, and it runs.",
    group: "Slides and film",
    useCase: "storyboard",
    board:
      "Six pictures: a girl finds a map, climbs a hill, meets a storm, takes a boat, reaches an island, and goes home with a friend. What is said in each scene is on its back, and above each stand its number and how long it lasts.",
    shows: [
      "scenes that play as a film",
      "what is said over a scene",
      "freehand drawing",
      "download as a video",
      "timeline",
    ],
    words: [
      "storyboard",
      "film",
      "video",
      "scenes",
      "scénarimage",
      "scénarios",
      "vidéos",
      "scènes",
      "dessin animé",
      "histoires",
      "bandes dessinées",
      "BD",
    ],
    steps: 6,
    load: scene(() => import("./storyboard-six.osidraw.json")),
  },
  {
    id: "mindmap-trip",
    name: "Mind map",
    description:
      "A school trip to the sea, drawn: a picture at each branch, and what hangs from it.",
    group: "Flowcharts and maps",
    useCase: "mind-map",
    board:
      "A bus in the middle and six branches, a colour and a small drawing each: where, who, money, food, weather, and if it goes wrong. Seventeen things to think of hang from them.",
    shows: ["curved lines that stay attached", "freehand drawing", "colour by branch"],
    words: [
      "mind map",
      "ideas",
      "branches",
      "cartes mentales",
      "cartes heuristiques",
      "schémas",
      "idées",
      "remue-méninges",
      "voyage scolaire",
      "école",
      "mer",
      "brainstorming",
      "mindmap",
    ],
    load: scene(() => import("./mindmap-trip.osidraw.json")),
  },
  {
    id: "uml-class",
    name: "Class diagram",
    description:
      "A theatre's seats and shows, with two kinds of seat, what belongs to what, and how many of each.",
    group: "Software",
    useCase: "uml-diagram",
    board:
      "Six classes, each a title and two lists: a theatre, its rooms, their seats, two kinds of seat, and the performances a room hosts. How many of each stands at the ends of the lines, and a key names the lines and the colours.",
    shows: [
      "arrow ends (triangle, diamond)",
      "elbow arrows",
      "dashed lines",
      "grouped boxes",
      "code font",
    ],
    words: [
      "uml",
      "class",
      "object",
      "diagrammes de classes",
      "schémas",
      "objets",
      "modélisation",
      "programmation",
      "informatique",
      "logiciels",
    ],
    load: scene(() => import("./uml-class.osidraw.json")),
  },
  {
    id: "sequence-bicycle",
    name: "Sequence diagram",
    description:
      "A borrowed bicycle, message by message: the rider, the phone, the station, and a lock that may need three tries.",
    group: "Software",
    useCase: "sequence-diagram",
    board:
      "Four who speak, over dotted lines that run down the page, and eight numbered messages between them: solid for a call, dashed for its answer. A tinted box goes round what may happen again. On the right, in plain words, what each one does, and a key.",
    shows: [
      "dotted and dashed lines",
      "arrows with labels",
      "tinted box round a part",
      "stick figure",
    ],
    words: [
      "uml",
      "sequence",
      "messages",
      "lifeline",
      "diagrammes de séquence",
      "schémas",
      "informatique",
      "logiciels",
      "vélos",
    ],
    load: scene(() => import("./sequence-bicycle.osidraw.json")),
  },
  {
    id: "wireframe-tablet",
    name: "Screen for a tablet",
    description: "A bus stop's screen: when the next buses come, and where they are on the way.",
    group: "Wireframes",
    useCase: "wireframe",
    board:
      "One screen: the minutes to the next bus, very large, the line with its seven stops and the bus on it, and four later buses, one of them cancelled. Three numbered remarks under it say why it is made so.",
    shows: ["frame", "curves", "text sizes", "numbered remarks", "grouped parts"],
    words: [
      "wireframe",
      "mockup",
      "website",
      "tablet",
      "screen",
      "ui",
      "maquettes",
      "écrans",
      "tablettes",
      "interfaces",
      "applications",
      "prototypes",
      "horaires de bus",
    ],
    load: scene(() => import("./wireframe-tablet.osidraw.json")),
  },
  {
    id: "wireframe-phone",
    name: "A phone screen, step by step",
    description:
      "One lost-cat notice filled in on a phone: the same screen at four moments, with the finger that moves it on.",
    group: "Wireframes",
    useCase: "wireframe",
    board:
      "Four phones, each a little lower than the last: nothing yet, the cat's picture, a map with a pin, and the finished notice. A finger presses on the first three, and an arrow goes from it to what comes next. Under the first three a numbered remark says why it is made so, and under the last a note says what to do with no signal.",
    shows: ["frames", "freehand drawing", "curved arrows", "sticky note"],
    words: [
      "wireframe",
      "mobile",
      "app",
      "phone",
      "maquettes",
      "téléphones",
      "écrans",
      "interfaces",
      "applications mobiles",
      "prototypes",
      "animal perdu",
      "chat perdu",
    ],
    load: scene(() => import("./wireframe-phone.osidraw.json")),
  },
  {
    id: "gantt-fair",
    name: "Gantt chart",
    description:
      "A village fair in ten weeks: three teams, who waits for whom, and the day that cannot move.",
    group: "Planning and meetings",
    useCase: "gantt-chart",
    board:
      "Nine bars in three bands, one a team, over weeks that count down to the fair. An hourglass and an arrow where one team waits for another, a tint over the weeks gone by, and a thick outline round what is late.",
    shows: ["boxes on a grid", "curved arrows", "colour by team", "freehand signs"],
    words: [
      "gantt",
      "planning",
      "schedule",
      "project",
      "diagrammes de Gantt",
      "calendriers",
      "planification",
      "projets",
      "rétroplanning",
      "tâches",
      "échéances",
      "fête de village",
      "échéanciers",
      "chronologies",
    ],
    load: scene(() => import("./gantt-fair.osidraw.json")),
  },
  {
    id: "lesson-water",
    name: "A lesson on one board",
    description:
      "Where rain comes from: one big drawing, four words, and three questions for the class.",
    group: "Teaching and study",
    useCase: "education",
    board:
      "Three frames to present in turn: a drawing of the sea, the hills and the rain with four numbered arrows, the four words explained, and three questions with room to answer and to draw.",
    shows: [
      "freehand with colour",
      "curved arrows",
      "sticky notes",
      "frames to present",
      "hand-drawn lettering",
    ],
    words: [
      "lesson",
      "school",
      "sciences",
      "water cycle",
      "leçons",
      "cours",
      "école",
      "classe",
      "élèves",
      "enseignement",
      "professeurs",
      "schémas",
      "cycle de l'eau",
    ],
    load: scene(() => import("./lesson-water.osidraw.json")),
  },
  {
    id: "maths-triangle",
    name: "Maths: triangle and ball",
    description:
      "A right-angled triangle with its squares, and the path of a thrown ball on squared paper.",
    group: "Teaching and study",
    useCase: "education",
    board:
      "Two frames. In the first, a triangle of 3, 4 and 5 with a square on each side, cut into 9, 16 and 25 small ones. In the second, a girl throws a ball: its path through five points, how high it goes, a table of the points, and a question to answer.",
    shows: ["closed lines filled", "squared paper", "curves", "dashed guides", "frames to present"],
    words: [
      "maths",
      "geometry",
      "graph",
      "triangle",
      "parabola",
      "géométrie",
      "mathématiques",
      "cours",
      "leçons",
      "exercices",
      "école",
      "triangle rectangle",
      "théorème de Pythagore",
      "paraboles",
      "courbes",
      "graphiques",
    ],
    load: scene(() => import("./maths-triangle.osidraw.json")),
  },
];

/** Category by category, and in each the order written above. */
export const TEMPLATES: readonly Template[] = GROUPS.flatMap((group) =>
  ALL.filter((template) => template.group === group),
);
