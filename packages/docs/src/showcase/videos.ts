import type { ComponentType } from "react";
import type { Field } from "./fields";
import newReleaseUrl from "./new-release/composition.ts?comp-url";
import { ReleaseControls } from "./new-release/controls";
import { fields as releaseFields, title as releaseTitle } from "./new-release/fields";
import newReleaseRender from "./new-release/render.ts?comp-url";
import lettersStill from "./new-release/stills/letters.jpg";
import vinylStill from "./new-release/stills/vinyl.jpg";
import windowsStill from "./new-release/stills/windows.jpg";
import raceUrl from "./race-finisher/composition.ts?comp-url";
import { RaceControls } from "./race-finisher/controls";
import { fields as raceFields, name as runnerName } from "./race-finisher/fields";
import raceRender from "./race-finisher/render.ts?comp-url";
import bibStill from "./race-finisher/stills/bib.jpg";
import boardStill from "./race-finisher/stills/board.jpg";
import routeStill from "./race-finisher/stills/route.jpg";
import saleAdUrl from "./sale-ad/composition.ts?comp-url";
import { changeProduct, SaleAdControls } from "./sale-ad/controls";
import { product, fields as saleAdFields } from "./sale-ad/fields";
import { SHAPES } from "./sale-ad/logic";
import saleAdRender from "./sale-ad/render.ts?comp-url";
import countdownStill from "./sale-ad/stills/countdown.jpg";
import receiptStill from "./sale-ad/stills/receipt.jpg";
import tapeStill from "./sale-ad/stills/tape.jpg";
import type { Showcase } from "./stage";
import type { Preset } from "./types";
import reportUrl from "./weekly-report/composition.ts?comp-url";
import { ReportControls } from "./weekly-report/controls";
import { owner, fields as reportFields } from "./weekly-report/fields";
import reportRender from "./weekly-report/render.ts?comp-url";
import barsStill from "./weekly-report/stills/bars.jpg";
import dotsStill from "./weekly-report/stills/dots.jpg";
import lineStill from "./weekly-report/stills/line.jpg";
import yearUrl from "./year-in-photos/composition.ts?comp-url";
import { YearControls } from "./year-in-photos/controls";
import { fields as yearFields, title as yearTitle } from "./year-in-photos/fields";
import yearRender from "./year-in-photos/render.ts?comp-url";
import filmStill from "./year-in-photos/stills/film.jpg";
import printsStill from "./year-in-photos/stills/prints.jpg";
import shapesStill from "./year-in-photos/stills/shapes.jpg";

export type ShowcaseVideo = {
  slug: string;
  title: string;
  /** A few words for the grid of demos. */
  short: string;
  /** The one thing this video shows. */
  summary: string;
  /** Colors the controls of the page. */
  accent: string;
  /** A composition.ts, compiled for the player. */
  moduleUrl: string;
  /** What a visitor plays with. Each video has its own, for the one thing it shows. */
  Controls: ComponentType<{ showcase: Showcase }>;
  /** What the entries of data are, such as "Product". */
  contentLabel: string;
  /** Picks another entry. Without it, only the template stays as it was. */
  onContent?: (next: Preset<Record<string, unknown>>, showcase: Showcase) => void;
  /** The first one also stands for the video in the list of all videos. */
  templates: { id: string; label: string; image: string }[];
  /** The first two values are what a swatch shows. */
  colors: { label: string; props: Record<string, string> }[];
  /** The text that is always in reach. */
  headline: Field;
  /** The rest of the data, for a visitor who wants to change everything. */
  fields: Field[];
  /** The size of the video, which can depend on its props. The props are empty until it loads. */
  size: (props: Record<string, unknown>) => { width: number; height: number };
  /** Tracks by FSM Team, whose license asks for a credit. */
  music: string[];
  /** This video as an MP4, made by the renderer. */
  renderUrl: string;
  /** The frame shown before play. */
  startFrame: number;
  /** What the server example loops over. */
  loop: { one: string; many: string };
};

const palette = (label: string, background: string, accent: string, ink: string) => ({
  label,
  props: { background, accent, ink },
});

export const VIDEOS: ShowcaseVideo[] = [
  {
    slug: "sale-ad",
    title: "Sale ad",
    short: "Change the price while it plays.",
    summary:
      "A price that is never out of date. Drag it while the ad plays, give each shopper their own, or run two versions of the ad against each other.",
    accent: "#4a57ff",
    moduleUrl: saleAdUrl,
    renderUrl: saleAdRender,
    music: ["Golden Rhythm"],
    Controls: SaleAdControls,
    contentLabel: "Product",
    onContent: changeProduct,
    templates: [
      { id: "tape", label: "Tape", image: tapeStill },
      { id: "receipt", label: "Receipt", image: receiptStill },
      { id: "countdown", label: "Countdown", image: countdownStill },
    ],
    colors: [
      { label: "Blue", props: { brand: "#2130ff" } },
      { label: "Yellow", props: { brand: "#ffd60a" } },
      { label: "Red", props: { brand: "#e5252a" } },
      { label: "Green", props: { brand: "#0b6b4a" } },
      { label: "Black", props: { brand: "#141414" } },
    ],
    headline: product,
    fields: saleAdFields,
    size: ({ shape }) => SHAPES[shape as keyof typeof SHAPES] ?? SHAPES.square,
    startFrame: 200,
    loop: { one: "product", many: "products" },
  },
  {
    slug: "year-in-photos",
    title: "Year in photos",
    short: "Your photos set the length.",
    summary:
      "Your users bring the photos, and the video makes room for them. Add your own or change how many there are, and the length follows.",
    accent: "#f2602a",
    moduleUrl: yearUrl,
    renderUrl: yearRender,
    music: ["Happy Days"],
    Controls: YearControls,
    contentLabel: "Whose year",
    templates: [
      { id: "shapes", label: "Shapes", image: shapesStill },
      { id: "prints", label: "Prints", image: printsStill },
      { id: "film", label: "Film", image: filmStill },
    ],
    colors: [
      palette("Orange", "#ff6b2c", "#ffe3b8", "#2a1206"),
      palette("Sage", "#dfe7d3", "#f2a65a", "#1f3a2b"),
      palette("Sea", "#12b5c9", "#ffd84d", "#052b33"),
      palette("Plum", "#3b1140", "#ff8fb1", "#fff0e6"),
      palette("Cream", "#fff4dc", "#e4412f", "#231a12"),
    ],
    headline: yearTitle,
    fields: yearFields,
    size: () => ({ width: 1080, height: 1920 }),
    startFrame: 120,
    loop: { one: "member", many: "members" },
  },
  {
    slug: "race-finisher",
    title: "Race finisher",
    short: "One video for each runner.",
    summary:
      "Thousands of runners, and a video for each one. Pick a runner or move the finish time, and the clock, the splits and the place follow.",
    accent: "#4c9a2a",
    moduleUrl: raceUrl,
    renderUrl: raceRender,
    music: ["Mighty Funky"],
    Controls: RaceControls,
    contentLabel: "Runner",
    templates: [
      { id: "route", label: "Course", image: routeStill },
      { id: "board", label: "Time board", image: boardStill },
      { id: "bib", label: "Bib", image: bibStill },
    ],
    colors: [
      palette("Forest", "#0b3b2e", "#c8ff3d", "#f3f1e4"),
      palette("Night", "#1d1147", "#ff5b8a", "#fff4ec"),
      palette("Sand", "#e9dfc9", "#ff4f1f", "#1b2a3a"),
      palette("Ice", "#d8ecf7", "#0a63ff", "#0c1f3f"),
      palette("Coal", "#17181b", "#ffb300", "#f6f6f2"),
    ],
    headline: runnerName,
    fields: raceFields,
    size: () => ({ width: 1920, height: 1080 }),
    startFrame: 330,
    loop: { one: "runner", many: "runners" },
  },
  {
    slug: "new-release",
    title: "New release",
    short: "The picture moves to the song.",
    summary:
      "Everything that moves here moves to the sound. The video listens to the track itself, so another song makes another video. Try one of yours.",
    accent: "#e23d76",
    moduleUrl: newReleaseUrl,
    renderUrl: newReleaseRender,
    music: ["Golden Rhythm", "Happy Days", "Mighty Funky"],
    Controls: ReleaseControls,
    contentLabel: "Track",
    templates: [
      { id: "vinyl", label: "Record", image: vinylStill },
      { id: "windows", label: "Shutters", image: windowsStill },
      { id: "letters", label: "Letters", image: lettersStill },
    ],
    colors: [
      palette("Midnight", "#101a4a", "#ffb627", "#fff6df"),
      palette("Pink", "#ffd9e8", "#ff4d1f", "#5a0f2e"),
      palette("Deep green", "#052e2b", "#2ce6c4", "#eafff7"),
      palette("Violet", "#5b21d6", "#ffe14a", "#fff7ff"),
      palette("Paper", "#f3efe4", "#d6361f", "#16130e"),
    ],
    headline: releaseTitle,
    fields: releaseFields,
    size: () => ({ width: 1080, height: 1080 }),
    startFrame: 200,
    loop: { one: "release", many: "releases" },
  },
  {
    slug: "weekly-report",
    title: "Weekly report",
    short: "A week of numbers as a video.",
    summary:
      "Numbers from your product, told as a video. Drag any day up or down while it plays, and the picture, the total and the best day change with it.",
    accent: "#7a4bff",
    moduleUrl: reportUrl,
    renderUrl: reportRender,
    music: ["Mighty Funky"],
    Controls: ReportControls,
    contentLabel: "Whose week",
    templates: [
      { id: "dots", label: "Dots", image: dotsStill },
      { id: "bars", label: "Bars", image: barsStill },
      { id: "line", label: "Line", image: lineStill },
    ],
    colors: [
      palette("Coffee", "#f6e7d3", "#e8502a", "#3b1d10"),
      palette("Green", "#0c5c4c", "#ffd23f", "#eafbe9"),
      palette("Lilac", "#ecebff", "#7a3cff", "#1d1a5e"),
      palette("Rose", "#ff9ec4", "#fff3c9", "#4d0726"),
      palette("Ink", "#13151c", "#58c7ff", "#f4f4ee"),
    ],
    headline: owner,
    fields: reportFields,
    size: () => ({ width: 1080, height: 1350 }),
    startFrame: 196,
    loop: { one: "customer", many: "customers" },
  },
];
