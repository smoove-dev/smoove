import { Easing, Rect } from "@smoove/core";
import BowlbyOne from "@smoove/google-fonts/bowlby-one";
import { type Canvas, hebrew, kicks, move, pop, word } from "../../kit";
import { bestDay, change, count, DAYS, total } from "../logic";
import type { ReportProps } from "../presets";
import { beat, dayAt, ENDING } from "../timing";

/** Seven walls of color fill the frame. The best day takes all of it at the end. */
export function bars({ comp, scene, width, height }: Canvas<ReportProps>): void {
  scene.add(new BowlbyOne({ weights: ["400"], styles: ["normal"] }), ...hebrew());
  const text = () => word("Bowlby One");
  const back = new Rect({ width, height });
  scene.add(back);
  const owner = text();
  const what = text();
  scene.add(owner.node, what.node);
  const column = width / 7;
  const days = DAYS.map(() => {
    const bar = new Rect({});
    const name = text();
    const value = text();
    scene.add(bar, name.node, value.node);
    return { bar, name, value };
  });
  const sum = text();
  const unit = text();
  const versus = text();
  const top = text();
  scene.add(sum.node, unit.node, versus.node, top.node);

  scene.register((at) => {
    const live = comp.props.get();
    const best = bestDay(live.days);
    const highest = Math.max(1, ...live.days);
    back.fill(live.background);

    const intro = move(at, [dayAt(0) - 12, dayAt(0) + 4], [0, 1], Easing.inOut(Easing.cubic));
    owner.set({
      text: live.owner,
      size: 190 - 116 * intro,
      fill: live.ink,
      x: 50,
      y: (1 - pop(at, 0)) * -400 + 420 - 360 * intro,
      within: width - 100,
    });
    what.set({
      text: `This week in ${live.what}`,
      size: 74 - 28 * intro,
      fill: live.accent,
      x: 52,
      y: 650 - 508 * intro + (1 - pop(at, 9)) * 800,
      within: width - 100,
    });

    const grow = move(at, [ENDING, ENDING + 16], [0, 1], Easing.inOut(Easing.cubic));
    const order = days
      .map((_, i) => i)
      .filter((i) => i !== best)
      .concat(best);
    for (const i of order) {
      const { bar, name, value } = days[i] as (typeof days)[number];
      const amount = live.days[i] ?? 0;
      const up = pop(at, dayAt(i) - 3, 190, 13);
      const full = 110 + (amount / highest) * (height - 440);
      const isBest = i === best;
      const tall = full * up + (isBest ? (height - full) * grow : -full * grow);
      const x = isBest ? i * column * (1 - grow) : i * column;
      const push = 1 + 0.02 * kicks(at, [dayAt(6) + 18]);
      bar.setAttrs({
        x: isBest ? x : x + 4,
        y: height - tall * push,
        width: isBest ? column + (width - column) * grow : column - 8,
        height: Math.max(0, tall * push),
        fill: isBest && at >= dayAt(6) + 14 ? live.accent : live.ink,
      });
      if (isBest) {
        bar.moveToTop();
        for (const line of [sum, unit, versus, top]) line.node.moveToTop();
      }
      const shown = 1 - move(at, [ENDING - 4, ENDING + 4]);
      const onBar = isBest && at >= dayAt(6) + 14 ? inkOn(live) : live.background;
      name.set({
        text: (DAYS[i] ?? "").slice(0, 2),
        size: 58,
        fill: onBar,
        x: x + column / 2,
        y: height - 84,
        align: "center",
      });
      value.set({
        text: count(amount * Math.min(1, up)),
        size: 54,
        fill: live.ink,
        x: x + column / 2,
        y: height - tall - 66,
        align: "center",
        within: column - 12,
      });
      name.node.opacity(shown * Math.min(1, up * 2));
      value.node.opacity(shown * Math.min(1, up * 2));
      name.node.moveToTop();
    }

    const ink = inkOn(live);
    const land = (n: number) => (1 - pop(at, ENDING + beat(n), 200, 15)) * 1200;
    const all = total(live.days) * move(at, [ENDING + 6, ENDING + 40], [0, 1]);
    top.set({
      text: live.owner,
      size: 74,
      fill: ink,
      x: 50,
      y: 70 - land(0.5),
      within: width - 100,
    });
    sum.set({
      text: count(all),
      size: 420,
      fill: ink,
      x: 50,
      y: 420 + land(0.3),
      within: width - 100,
    });
    unit.set({
      text: live.what,
      size: 130,
      fill: ink,
      x: 54,
      y: 850 + land(1),
      within: width - 100,
    });
    versus.set({
      text: change(total(live.days), live.before),
      size: 80,
      fill: ink,
      x: 54,
      y: 1180 + land(2),
      within: width - 108,
    });
    for (const line of [sum, unit, versus, top]) line.node.visible(at >= ENDING + 9);
  });
}

/** The ink or the background, whichever reads better on the accent. */
function inkOn({ accent, ink, background }: ReportProps): string {
  const light = (color: string) =>
    [1, 3, 5].reduce((sum, i) => sum + Number.parseInt(color.slice(i, i + 2), 16), 0);
  return Math.abs(light(accent) - light(ink)) > Math.abs(light(accent) - light(background))
    ? ink
    : background;
}
