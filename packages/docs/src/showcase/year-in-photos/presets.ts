import type { Preset } from "../types";
import corgi1 from "./assets/corgi-1.jpg";
import corgi2 from "./assets/corgi-2.jpg";
import corgi3 from "./assets/corgi-3.jpg";
import corgi4 from "./assets/corgi-4.jpg";
import corgi5 from "./assets/corgi-5.jpg";
import corgi6 from "./assets/corgi-6.jpg";
import corgi7 from "./assets/corgi-7.jpg";
import corgi8 from "./assets/corgi-8.jpg";
import corgi9 from "./assets/corgi-9.jpg";
import family1 from "./assets/family-1.jpg";
import family2 from "./assets/family-2.jpg";
import family3 from "./assets/family-3.jpg";
import family4 from "./assets/family-4.jpg";
import family5 from "./assets/family-5.jpg";
import family6 from "./assets/family-6.jpg";
import family7 from "./assets/family-7.jpg";
import family8 from "./assets/family-8.jpg";
import family9 from "./assets/family-9.jpg";
import travel1 from "./assets/travel-1.jpg";
import travel2 from "./assets/travel-2.jpg";
import travel3 from "./assets/travel-3.jpg";
import travel4 from "./assets/travel-4.jpg";
import travel5 from "./assets/travel-5.jpg";
import travel6 from "./assets/travel-6.jpg";
import travel7 from "./assets/travel-7.jpg";
import travel8 from "./assets/travel-8.jpg";
import travel9 from "./assets/travel-9.jpg";

export type YearProps = {
  title: string;
  year: string;
  /** From the start of the year to its end. */
  photos: string[];
  background: string;
  ink: string;
  accent: string;
  template: "prints" | "film" | "shapes";
};

export const presets: Preset<YearProps>[] = [
  {
    id: "corgi",
    label: "A dog",
    image: corgi4,
    props: {
      title: "Biscuit's year",
      year: "2026",
      photos: [corgi1, corgi2, corgi3, corgi4, corgi5, corgi6, corgi7, corgi8, corgi9],
      background: "#ff6b2c",
      ink: "#2a1206",
      accent: "#ffe3b8",
      template: "shapes",
    },
  },
  {
    id: "family",
    label: "A family",
    image: family6,
    props: {
      title: "Our year outside",
      year: "2026",
      photos: [family1, family2, family3, family4, family5, family6, family7, family8, family9],
      background: "#dfe7d3",
      ink: "#1f3a2b",
      accent: "#f2a65a",
      template: "shapes",
    },
  },
  {
    id: "travel",
    label: "A trip",
    image: travel2,
    props: {
      title: "Weekends away",
      year: "2026",
      photos: [travel1, travel2, travel3, travel4, travel5, travel6, travel7, travel8, travel9],
      background: "#12b5c9",
      ink: "#052b33",
      accent: "#ffd84d",
      template: "shapes",
    },
  },
];
