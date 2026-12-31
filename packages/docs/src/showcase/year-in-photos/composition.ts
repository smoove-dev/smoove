import { Composition, interpolate, Sequence } from "@smoove/core";
import { Audio } from "@smoove/media";
import { clamp } from "../kit";
import music from "./assets/music.mp3";
import { lengthFor } from "./plan";
import type { YearProps } from "./presets";
import { film } from "./templates/film";
import { prints } from "./templates/prints";
import { shapes } from "./templates/shapes";

export { presets } from "./presets";

/** New photos make a new video, because its length depends on how many there are. */
export const rebuildOn = ["photos", "template"] as const;

const TEMPLATES = { prints, film, shapes };
const width = 1080;
const height = 1920;

export function create(props: YearProps): Composition<YearProps> {
  const length = lengthFor(props.photos.length);
  const comp = new Composition<YearProps>({
    id: "year-in-photos",
    width,
    height,
    fps: 30,
    durationInFrames: length,
    maxWaitInSeconds: 15,
    props,
    transcript: ({ props: { title, year, photos } }) =>
      `${title}. ${year}. ${photos.length} ${photos.length === 1 ? "photo" : "photos"}.`,
  });
  const scene = new Sequence();
  comp.add(scene);
  TEMPLATES[props.template]({ comp, scene, props, width, height, u: 1 });

  const audio = new Audio({ src: music });
  scene.add(audio);
  scene.register((at) => {
    audio.setVolume(interpolate(at, [length - 40, length - 1], [1, 0], clamp));
  });
  return comp;
}
