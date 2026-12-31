import { Composition, interpolate, Sequence } from "@smoove/core";
import { Audio } from "@smoove/media";
import { clamp } from "../kit";
import music from "./assets/music.mp3";
import { formatEndDate, formatPrice, percentOff, SHAPES, savingText } from "./logic";
import type { SaleAdProps } from "./presets";
import { countdown } from "./templates/countdown";
import { receipt } from "./templates/receipt";
import { tape } from "./templates/tape";
import { LENGTH } from "./timing";

export { presets } from "./presets";

/** Everything else changes while the ad plays. */
export const rebuildOn = ["photo", "shape", "template"] as const;

const TEMPLATES = { tape, receipt, countdown };

export function create(props: SaleAdProps): Composition<SaleAdProps> {
  const { width, height } = SHAPES[props.shape];
  const comp = new Composition<SaleAdProps>({
    id: "sale-ad",
    width,
    height,
    fps: 30,
    durationInFrames: LENGTH,
    maxWaitInSeconds: 15,
    props,
    transcript: ({ props: ad }) => {
      const now = formatPrice(ad.newPrice, ad.currency);
      const price = percentOff(ad.oldPrice, ad.newPrice)
        ? `Was ${formatPrice(ad.oldPrice, ad.currency)}, now ${now}. ${savingText(ad)}.`
        : now && `${now}.`;
      const ends = formatEndDate(ad.endDate);
      return [
        `${ad.product}.`,
        ad.note && `${ad.note}.`,
        price,
        ends && `Until ${ends}.`,
        `${ad.shop}.`,
      ]
        .filter(Boolean)
        .join(" ");
    },
  });
  const scene = new Sequence();
  comp.add(scene);

  const u = Math.min(width, height) / 1080;
  TEMPLATES[props.template]({ comp, scene, props, width, height, u });

  const audio = new Audio({ src: music });
  scene.add(audio);
  scene.register((at) => {
    audio.setVolume(interpolate(at, [LENGTH - 24, LENGTH - 1], [1, 0], clamp));
  });
  return comp;
}
