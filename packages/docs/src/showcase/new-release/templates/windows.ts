import { Group, Rect } from "@smoove/core";
import Syne from "@smoove/google-fonts/syne";
import { cover, hebrew, pop, word } from "../../kit";
import type { Listening } from "../composition";
import { outNow } from "../lines";

const COLUMNS = 24;
const GAP = 6;

type Pen = Pick<CanvasRenderingContext2D, "rect">;

/** The sound opens the shutters in front of the cover. */
export function windows({ comp, scene, props, width, height, hear }: Listening): void {
  scene.add(new Syne({ weights: ["800"], styles: ["normal"] }), ...hebrew());
  const back = new Rect({ width, height });
  const faint = cover(props.cover, width, height);
  faint.opacity(0.14);

  // Open parts, as [x, y, width, height]
  let open: [number, number, number, number][] = [];
  const shutters = new Group({
    clipFunc: (pen: Pen) => {
      for (const [x, y, w, h] of open) pen.rect(x, y, w, h);
    },
  });
  const picture = cover(props.cover, width, height);
  picture.origin("center");
  shutters.add(picture);
  scene.add(back, faint, shutters);

  const caps = Array.from({ length: COLUMNS * 2 }, () => new Rect({ height: 10 }));
  scene.add(...caps);
  const plate = new Rect({ y: height - 250, height: 250, width });
  const title = word("Syne", "800");
  const artist = word("Syne", "800");
  scene.add(plate, title.node, artist.node);

  scene.register((at) => {
    const live = comp.props.get();
    const levels = hear(at);
    const bass = ((levels[0] ?? 0) + (levels[1] ?? 0) + (levels[2] ?? 0)) / 3;
    back.fill(live.background);

    const column = (width + GAP) / COLUMNS;
    const middle = (height - 250) / 2;
    open = Array.from({ length: COLUMNS }, (_, i) => {
      // Bass in the middle, treble at both sides
      const side = Math.abs(i - (COLUMNS - 1) / 2) / (COLUMNS / 2);
      const band = Math.floor(side * levels.length);
      const level = (levels[band] ?? 0) * Math.min(1, at / 20);
      const half = 14 + level ** 0.8 * (middle - 30);
      const x = i * column;
      for (const [k, y] of [middle - half - 20, middle + half + 10].entries()) {
        caps[i * 2 + k]?.setAttrs({ x, y, width: column - GAP, fill: live.accent });
      }
      return [x, middle - half, column - GAP, half * 2];
    });
    const zoom = 1.06 + 0.07 * bass;
    picture.scale({ x: zoom, y: zoom });

    plate.fill(live.background);
    title.set({
      text: live.title,
      size: 140,
      fill: live.ink,
      x: 50,
      y: height - 238 + (1 - pop(at, 6)) * 300,
      within: width - 100,
    });
    artist.set({
      text: outNow(live.artist),
      size: 48,
      fill: live.accent,
      x: 54,
      y: height - 74 + (1 - pop(at, 14)) * 200,
      within: width - 100,
    });
  });
}
