import { Circle, Easing, Group, Line, Rect, random } from "@smoove/core";
import Bricolage from "@smoove/google-fonts/bricolage-grotesque";
import { type Canvas, hebrew, kicks, move, pop, word } from "../../kit";
import {
  clockAt,
  formatTime,
  ordinal,
  type Point,
  paceOf,
  placeOf,
  ripple,
  routePoints,
  splitsOf,
} from "../logic";
import type { RaceProps } from "../presets";
import { beat, covered, FINISH, START } from "../timing";

const MAP = { x: 720, y: 90, width: 1140, height: 900 };
const FLAGS = 9;

/** A camera runs along the route, and pulls back at the finish line. */
export function route({ comp, scene, width, height }: Canvas<RaceProps>): void {
  scene.add(new Bricolage({ weights: ["800"], styles: ["normal"] }), ...hebrew());
  const text = () => word("Bricolage Grotesque", "800");

  const back = new Rect({ width, height });
  const camera = new Group();
  scene.add(back, camera);

  // Streets that lean the same way, so the ground moves under the runner
  const r = random("streets");
  const streets = Array.from({ length: 34 }, (_, i) => {
    const across = i % 2 === 0;
    const at = -900 + (i / 34) * 4200;
    const lean = r.range(-90, 90);
    return new Line({
      points: across ? [-900, at + lean, 3000, at - lean] : [at + lean, -900, at - lean, 2400],
      strokeWidth: r.pick([5, 9, 9, 26]),
      opacity: 0.09,
    });
  });
  camera.add(...streets);

  const whole = new Line({
    points: [],
    strokeWidth: 20,
    lineCap: "round",
    lineJoin: "round",
    opacity: 0.22,
  });
  const run = new Line({ points: [], strokeWidth: 26, lineCap: "round", lineJoin: "round" });
  camera.add(whole, run);
  const flags = Array.from({ length: FLAGS }, () => {
    const flag = new Group();
    const dot = new Circle({ radius: 17, strokeWidth: 9 });
    const plate = new Rect({ y: -86, height: 60, cornerRadius: 12 });
    const label = text();
    flag.add(dot, plate, label.node);
    camera.add(flag);
    return { flag, dot, plate, label };
  });
  const pulse = new Circle({ radius: 40, opacity: 0.35 });
  const runner = new Circle({ radius: 27, strokeWidth: 11 });
  camera.add(pulse, runner);

  // Words sit on a solid side, so the map can run under its edge
  const side = new Rect({ height, width: 660 });
  const name = [text(), text()];
  const race = text();
  const clock = text();
  const distance = text();
  const place = text();
  const facts = text();
  scene.add(
    side,
    race.node,
    ...name.map(({ node }) => node),
    clock.node,
    distance.node,
    place.node,
    facts.node,
  );

  let known: { route: string; points: Point[] } | null = null;
  scene.register((at) => {
    const live = comp.props.get();
    if (known?.route !== live.route) {
      const points = routePoints(live.route).map(({ x, y }) => ({
        x: MAP.x + x * MAP.width,
        y: MAP.y + y * MAP.height,
      }));
      known = { route: live.route, points };
    }
    const { points } = known;
    const splits = splitsOf(live);
    const share = covered(at);
    const exact = share * (points.length - 1);
    const from = points[Math.floor(exact)] as Point;
    const to = points[Math.min(points.length - 1, Math.floor(exact) + 1)] as Point;
    const part = exact % 1;
    const here = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };

    back.fill(live.background);
    for (const street of streets) street.stroke(live.ink);
    whole.stroke(live.ink);
    whole.points(points.flatMap(({ x, y }) => [x, y]));
    run.stroke(live.accent);
    run.points([
      ...points.slice(0, Math.floor(exact) + 1).flatMap(({ x, y }) => [x, y]),
      here.x,
      here.y,
    ]);

    // Close to the runner on the way, all of the route before and after
    const close =
      move(at, [START - 14, START + 26], [0, 1], Easing.inOut(Easing.cubic)) -
      move(at, [FINISH - 10, FINISH + 26], [0, 1], Easing.inOut(Easing.cubic));
    const scale = 1 + 1.15 * close + 0.02 * kicks(at, [FINISH]);
    const middle = { x: 1290, y: height / 2 };
    // The camera looks a little ahead of the runner.
    const ahead = points[Math.min(points.length - 1, Math.floor(exact) + 7)] as Point;
    const look = {
      x: middle.x + ((here.x + ahead.x) / 2 - middle.x) * close,
      y: middle.y + ((here.y + ahead.y) / 2 - middle.y) * close,
    };
    camera.scale({ x: scale, y: scale });
    camera.position({ x: middle.x - look.x * scale, y: middle.y - look.y * scale });

    flags.forEach(({ flag, dot, plate, label }, i) => {
      const split = splits[i];
      flag.visible(split !== undefined);
      if (!split) return;
      const at2 = START + (split.km / live.km) * (FINISH - START);
      const up = pop(at, at2, 280, 14);
      const spot = points[Math.round((split.km / live.km) * (points.length - 1))] as Point;
      flag.position(spot);
      const size = 1 / (1 + 0.5 * close);
      flag.scale({ x: size, y: size });
      dot.setAttrs({ fill: up > 0 ? live.accent : live.background, stroke: live.ink });
      const last = i === splits.length - 1;
      const { width: long } = label.set({
        text: last ? "Finish" : `${split.km} km  ${formatTime(split.total)}`,
        size: 34 * up,
        fill: live.background,
        y: -56 - 17 * up,
        align: "center",
      });
      plate.setAttrs({
        x: (-long - 36 * up) / 2,
        width: long + 36 * up,
        height: 56 * up,
        y: -56 - 28 * up,
        fill: live.ink,
      });
    });

    const step = ripple(at, START, 9);
    pulse.setAttrs({
      ...here,
      fill: live.accent,
      radius: 30 + 44 * step,
      opacity: at > START && at < FINISH ? 0.45 * (1 - step) : 0,
    });
    runner.setAttrs({ ...here, fill: live.background, stroke: live.accent });
    const bump = 1 + 0.5 * kicks(at, [FINISH], 8);
    runner.scale({ x: bump / (1 + 0.4 * close), y: bump / (1 + 0.4 * close) });

    // Words. They grow at the finish.
    const done = pop(at, FINISH, 150, 15);
    side.fill(live.background);
    const enter = (delay: number) => (1 - pop(at, delay, 170, 17)) * -760;
    const pad = 80;
    race.set({
      text: live.race,
      size: 42,
      fill: live.accent,
      x: pad + enter(0),
      y: 84,
      within: 540,
    });
    const [first = "", ...rest] = live.name.split(" ");
    [first, rest.join(" ")].forEach((part2, i) => {
      name[i]?.set({
        text: part2,
        size: 132,
        fill: live.ink,
        x: pad + enter(5 + i * 5),
        y: 140 + i * 126,
        within: 560,
      });
    });
    const time = formatTime(at < FINISH ? clockAt(splits, share) : live.seconds);
    clock.set({
      text: time,
      size: 150 + 60 * done,
      fill: at < FINISH ? live.ink : live.accent,
      x: pad + enter(12),
      y: 640 - 190 * done,
      within: 580,
    });
    distance.set({
      text: `${(share * live.km).toFixed(1)} of ${live.km} km`,
      size: 46,
      fill: live.ink,
      x: pad + enter(16),
      y: 810 + (done > 0 ? 500 * done : 0),
    });
    place.set({
      text: `${ordinal(placeOf(live))} place`,
      size: 84,
      fill: live.ink,
      x: pad - (1 - pop(at, FINISH + beat(1), 200, 16)) * 800,
      y: 690,
      within: 560,
    });
    facts.set({
      text: `of ${live.runners.toLocaleString("en-US")}, at ${paceOf(live.seconds, live.km)} per km`,
      size: 40,
      fill: live.ink,
      x: pad - (1 - pop(at, FINISH + beat(1.5), 200, 16)) * 800,
      y: 800,
      within: 560,
    });
  });
}
