import type { Preset } from "../types";

export type ReportProps = {
  /** Whose week it is. */
  owner: string;
  /** What is counted. */
  what: string;
  /** Monday to Sunday. */
  days: number[];
  /** The whole week before. */
  before: number;
  background: string;
  ink: string;
  accent: string;
  template: "bars" | "dots" | "line";
};

export const presets: Preset<ReportProps>[] = [
  {
    id: "coffee",
    label: "A coffee shop",
    props: {
      owner: "Corner Coffee",
      what: "flat whites",
      days: [82, 74, 96, 110, 148, 187, 131],
      before: 739,
      background: "#f6e7d3",
      ink: "#3b1d10",
      accent: "#e8502a",
      template: "dots",
    },
  },
  {
    id: "bikes",
    label: "City bikes",
    props: {
      owner: "Velo City",
      what: "rides",
      days: [1840, 2010, 1420, 2230, 2480, 1610, 1190],
      before: 13410,
      background: "#0c5c4c",
      ink: "#eafbe9",
      accent: "#ffd23f",
      template: "dots",
    },
  },
  {
    id: "letter",
    label: "A newsletter",
    props: {
      owner: "The Slow Letter",
      what: "new readers",
      days: [31, 118, 64, 42, 39, 22, 27],
      before: 268,
      background: "#ecebff",
      ink: "#1d1a5e",
      accent: "#7a3cff",
      template: "dots",
    },
  },
  {
    id: "bakery",
    label: "A bakery",
    props: {
      owner: "Crumb & Co",
      what: "loaves",
      days: [0, 120, 135, 128, 164, 240, 212],
      before: 1040,
      background: "#ff9ec4",
      ink: "#4d0726",
      accent: "#fff3c9",
      template: "dots",
    },
  },
];
