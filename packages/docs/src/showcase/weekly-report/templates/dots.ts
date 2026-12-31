import { Circle, Rect, random } from "@smoove/core";
import YoungSerif from "@smoove/google-fonts/young-serif";
import { type Canvas, hebrew, move, pop, word } from "../../kit";
import { bestDay, change, count, DAYS, dotValue, total } from "../logic";
import type { ReportProps } from "../presets";
import { beat, dayAt, ENDING } from "../timing";

const MOST = 10;
const PER_ROW = 2;
const FLOOR = 1210;

/** The week falls out of the sky, a dot for every few. At the end the dots gather. */
export function dots({ comp, scene, width, height }: Canvas<ReportProps>): void {
  scene.add(new YoungSerif({ weights: ["400"], styles: ["normal"] }), ...hebrew());
  const text = () => word("Young Serif");
  const back = new Rect({ width, height });
  const floor = new Rect({ x: 40, y: FLOOR, width: width - 80, height: 5 });
  scene.add(back, floor);
  const column = (width - 80) / 7;
  const radius = column / PER_ROW / 2 - 2;
  const r = random("dots");
  const balls = DAYS.flatMap((_, day) =>
    Array.from({ length: MOST * PER_ROW }, (_, n) => {
      const node = new Circle({ radius });
      scene.add(node);
      return { node, day, n, late: r.range(0, 3), drift: r.range(-30, 30), turn: r() };
    }),
  );
  const names = DAYS.map(text);
  const values = DAYS.map(text);
  const owner = text();
  const what = text();
  const key = text();
  const sum = text();
  const versus = text();
  scene.add(...[...names, ...values, owner, what, key, sum, versus].map(({ node }) => node));

  scene.register((at) => {
    const live = comp.props.get();
    const best = bestDay(live.days);
    const each = dotValue(Math.max(...live.days), MOST * PER_ROW);
    back.fill(live.background);
    floor.fill(live.ink);
    const end = at >= ENDING;
    const shown = 1 - move(at, [ENDING, ENDING + 10]);
    floor.scaleX(pop(at, beat(2), 120, 18) * shown);

    owner.set({
      text: live.owner,
      size: 118,
      fill: live.ink,
      x: 50,
      y: 64 - (1 - pop(at, 0)) * 300,
      within: width - 100,
    });
    what.set({
      text: `This week in ${live.what}`,
      size: 56,
      fill: live.ink,
      x: 54,
      y: 196 - (1 - pop(at, 8)) * 400,
      within: width - 100,
    });
    key.set({ text: `One dot is ${count(each)}`, size: 40, fill: live.accent, x: 54, y: 274 });
    key.node.opacity(each > 1 ? move(at, [beat(3), beat(4)]) * shown : 0);

    let index = 0;
    const amounts = live.days.map((value) => Math.round(value / each));
    const all = amounts.reduce((a, b) => a + b, 0);
    for (const { node, day, n, late, drift, turn } of balls) {
      const exists = n < (amounts[day] ?? 0);
      node.visible(exists);
      if (!exists) continue;
      const mine = index++;
      const start = dayAt(day) - 8 + n * 0.5 + late;
      const home = {
        x: 40 + day * column + column / 2 + ((n % PER_ROW) - (PER_ROW - 1) / 2) * radius * 2.06,
        y: FLOOR - radius - Math.floor(n / PER_ROW) * radius * 2.02,
      };
      // Falls, then two small bounces
      const t = Math.max(0, at - start) / 13;
      const drop = home.y + 200;
      const height2 =
        t < 1
          ? drop * (1 - t * t)
          : t < 1.7
            ? 90 * bounce((t - 1) / 0.7)
            : t < 2.1
              ? 24 * bounce((t - 1.7) / 0.4)
              : 0;
      const y = home.y - height2;

      // A flower of dots, in the order they fell
      const gather = pop(at, ENDING + mine * 0.12, 70, 13);
      const angle = mine * 2.39996 + at * 0.006;
      const far = Math.sqrt((mine + 0.5) / Math.max(1, all)) * 400;
      const beat2 = 1 + 0.05 * Math.sin((at / 18) * Math.PI * 2 - far / 60);
      const goal = {
        x: width / 2 + Math.cos(angle) * far * beat2,
        y: 760 + Math.sin(angle) * far * beat2,
      };
      node.position({
        x: home.x + (goal.x - home.x) * gather + (end ? 0 : (drift * height2) / 1300),
        y: y + (goal.y - y) * gather,
      });
      const size = 1 - gather * (1 - Math.min(1, 9.5 / Math.sqrt(all)) * (0.8 + turn * 0.3));
      node.scale({ x: size, y: size });
      node.fill(day === best ? live.accent : live.ink);
      node.opacity(1 - 0.72 * gather * (day === best ? 0.2 : 1));
    }

    names.forEach((name, i) => {
      const enter = pop(at, dayAt(i) - 6);
      name.set({
        text: (DAYS[i] ?? "").slice(0, 3),
        size: 46,
        fill: live.ink,
        x: 40 + (i + 0.5) * column,
        y: FLOOR + 24,
        align: "center",
      });
      name.node.opacity(enter * shown);
      const rows = Math.ceil((amounts[i] ?? 0) / PER_ROW);
      values[i]?.set({
        text: count(live.days[i] ?? 0),
        size: 50,
        fill: i === best ? live.accent : live.ink,
        x: 40 + (i + 0.5) * column,
        y: FLOOR - rows * radius * 2.02 - 70,
        align: "center",
        within: column - 8,
      });
      values[i]?.node.opacity(move(at, [dayAt(i) + 22, dayAt(i) + 30]) * shown);
    });

    const land = pop(at, ENDING + beat(1), 170, 14);
    sum.set({
      text: count(total(live.days) * move(at, [ENDING + beat(1), ENDING + beat(3)])),
      size: 340 * land,
      fill: live.ink,
      x: width / 2,
      y: 760 - 170 * land,
      align: "center",
      within: width - 80,
    });
    sum.node.visible(at >= ENDING + beat(1));
    versus.set({
      text: change(total(live.days), live.before),
      size: 72,
      fill: live.ink,
      x: width / 2,
      y: 1240 + (1 - pop(at, ENDING + beat(2.5))) * 200,
      align: "center",
      within: width - 100,
    });
  });
}

/** Up and down once, for 0 to 1. */
const bounce = (t: number) => 4 * t * (1 - t);
