import { Composition, interpolate, Sequence } from "@smoove/core";
import { Audio } from "@smoove/media";
import { type Canvas, clamp } from "../kit";
import { listen } from "./ear";
import type { ReleaseProps } from "./presets";
import { letters } from "./templates/letters";
import { vinyl } from "./templates/vinyl";
import { windows } from "./templates/windows";

export { presets } from "./presets";
export { readTrack } from "./read-track";

export const rebuildOn = ["track", "cover", "template"] as const;

export const BANDS = 24;
const LENGTH = 450;
const SIZE = 1080;

/** `hear` gives the level of every band, from bass to treble, on a frame. */
export type Listening = Canvas<ReleaseProps> & { hear: (at: number) => number[] };

const TEMPLATES = { windows, vinyl, letters };

export function create(props: ReleaseProps): Composition<ReleaseProps> {
  const comp = new Composition<ReleaseProps>({
    id: "new-release",
    width: SIZE,
    height: SIZE,
    fps: 30,
    durationInFrames: LENGTH,
    maxWaitInSeconds: 15,
    props,
    transcript: ({ props: { title, artist } }) =>
      `${artist ? `${title} by ${artist}` : title}. Out now.`,
  });
  const scene = new Sequence();
  comp.add(scene);

  const audio = new Audio({ src: props.track, introspect: { bands: BANDS } });
  scene.add(audio);
  const hear = listen((at) => audio.bandsAt(at), LENGTH);
  TEMPLATES[props.template]({ comp, scene, props, width: SIZE, height: SIZE, u: 1, hear });

  scene.register((at) => {
    audio.setVolume(interpolate(at, [LENGTH - 30, LENGTH - 1], [1, 0], clamp));
  });
  return comp;
}
