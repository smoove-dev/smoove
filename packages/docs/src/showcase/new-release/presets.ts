import type { Preset } from "../types";
import car from "./assets/car.jpg";
import goldenRhythm from "./assets/golden-rhythm.mp3";
import happyDays from "./assets/happy-days.mp3";
import hill from "./assets/hill.jpg";
import mightyFunky from "./assets/mighty-funky.mp3";
import puppy from "./assets/puppy.jpg";

export type ReleaseProps = {
  title: string;
  artist: string;
  cover: string;
  track: string;
  background: string;
  ink: string;
  accent: string;
  template: "windows" | "vinyl" | "letters";
};

export const presets: Preset<ReleaseProps>[] = [
  {
    id: "golden",
    label: "Golden Rhythm",
    image: hill,
    props: {
      title: "Golden Rhythm",
      artist: "FSM Team",
      cover: hill,
      track: goldenRhythm,
      background: "#101a4a",
      ink: "#fff6df",
      accent: "#ffb627",
      template: "vinyl",
    },
  },
  {
    id: "happy",
    label: "Happy Days",
    image: puppy,
    props: {
      title: "Happy Days",
      artist: "FSM Team",
      cover: puppy,
      track: happyDays,
      background: "#ffd9e8",
      ink: "#5a0f2e",
      accent: "#ff4d1f",
      template: "vinyl",
    },
  },
  {
    id: "funky",
    label: "Mighty Funky",
    image: car,
    props: {
      title: "Mighty Funky",
      artist: "FSM Team",
      cover: car,
      track: mightyFunky,
      background: "#052e2b",
      ink: "#eafff7",
      accent: "#2ce6c4",
      template: "vinyl",
    },
  },
];
