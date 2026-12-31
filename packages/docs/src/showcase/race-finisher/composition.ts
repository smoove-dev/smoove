import { Composition, interpolate, Sequence } from "@smoove/core";
import { Audio } from "@smoove/media";
import { clamp } from "../kit";
import music from "./assets/music.mp3";
import { formatTime, ordinal, paceOf, placeOf } from "./logic";
import type { RaceProps } from "./presets";
import { bib } from "./templates/bib";
import { board } from "./templates/board";
import { route } from "./templates/route";
import { LENGTH } from "./timing";

export { presets } from "./presets";

export const rebuildOn = ["template"] as const;

const TEMPLATES = { route, board, bib };
const width = 1920;
const height = 1080;

export function create(props: RaceProps): Composition<RaceProps> {
  const comp = new Composition<RaceProps>({
    id: "race-finisher",
    width,
    height,
    fps: 30,
    durationInFrames: LENGTH,
    maxWaitInSeconds: 15,
    props,
    transcript: ({ props: run }) =>
      `${run.name}, ${run.race}. ${run.km} kilometers in ${formatTime(run.seconds)}. ` +
      `${paceOf(run.seconds, run.km)} for each kilometer. ` +
      `${ordinal(placeOf(run))} of ${run.runners.toLocaleString("en-US")}.`,
  });
  const scene = new Sequence();
  comp.add(scene);
  TEMPLATES[props.template]({ comp, scene, props, width, height, u: 1 });

  const audio = new Audio({ src: music });
  scene.add(audio);
  scene.register((at) => {
    audio.setVolume(interpolate(at, [LENGTH - 30, LENGTH - 1], [1, 0], clamp));
  });
  return comp;
}
