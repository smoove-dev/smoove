import { Composition, interpolate, Sequence } from "@smoove/core";
import { Audio } from "@smoove/media";
import { clamp } from "../kit";
import music from "./assets/music.mp3";
import { bestDay, change, count, DAYS, total } from "./logic";
import type { ReportProps } from "./presets";
import { bars } from "./templates/bars";
import { dots } from "./templates/dots";
import { line } from "./templates/line";
import { LENGTH } from "./timing";

export { presets } from "./presets";

export const rebuildOn = ["template"] as const;

const TEMPLATES = { bars, dots, line };
const width = 1080;
const height = 1350;

export function create(props: ReportProps): Composition<ReportProps> {
  const comp = new Composition<ReportProps>({
    id: "weekly-report",
    width,
    height,
    fps: 30,
    durationInFrames: LENGTH,
    maxWaitInSeconds: 15,
    props,
    transcript: ({ props: { owner, what, days, before } }) =>
      [
        `${owner}, this week.`,
        ...days.map((value, i) => `${DAYS[i]}: ${count(value)}.`),
        `${count(total(days))} ${what}. The best day was ${DAYS[bestDay(days)]}.`,
        change(total(days), before) && `${change(total(days), before)}.`,
      ]
        .filter(Boolean)
        .join(" "),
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
