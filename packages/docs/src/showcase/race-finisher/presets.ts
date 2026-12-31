import type { Preset } from "../types";
import type { Route } from "./logic";

export type RaceProps = {
  name: string;
  bib: number;
  race: string;
  km: number;
  /** The finish time. */
  seconds: number;
  /** How many people ran. */
  runners: number;
  route: Route;
  background: string;
  ink: string;
  accent: string;
  template: "route" | "board" | "bib";
};

const marathon = {
  race: "Porto Marathon",
  km: 42.195,
  runners: 8412,
  route: "river",
  background: "#0b3b2e",
  ink: "#f3f1e4",
  accent: "#c8ff3d",
  template: "route",
} as const;

export const presets: Preset<RaceProps>[] = [
  {
    id: "maya",
    label: "Maya Lindqvist",
    props: { ...marathon, name: "Maya Lindqvist", bib: 2107, seconds: 13328 },
  },
  {
    id: "tomas",
    label: "Tomás Rey",
    props: { ...marathon, name: "Tomás Rey", bib: 88, seconds: 9684 },
  },
  {
    id: "aiko",
    label: "Aiko Tanabe",
    props: {
      ...marathon,
      name: "Aiko Tanabe",
      bib: 514,
      race: "Harbor Night 10K",
      km: 10,
      seconds: 2465,
      runners: 1950,
      route: "loop",
      background: "#1d1147",
      ink: "#fff4ec",
      accent: "#ff5b8a",
    },
  },
  {
    id: "sam",
    label: "Sam Okafor",
    props: {
      ...marathon,
      name: "Sam Okafor",
      bib: 731,
      race: "Cape Trail Half",
      km: 21.1,
      seconds: 7730,
      runners: 1204,
      route: "coast",
      background: "#e9dfc9",
      ink: "#1b2a3a",
      accent: "#ff4f1f",
    },
  },
];
