import { Circle, Easing, Group, interpolate, Line, Rect } from "@smoove/core";
import SpaceGrotesk from "@smoove/google-fonts/space-grotesk";
import { type Canvas, clamp, hebrew, move, pop, word } from "../../kit";
import { bestDay, change, count, DAYS, total } from "../logic";
import type { ReportProps } from "../presets";
import { beat, dayAt, ENDING } from "../timing";

const STEP = 620;
const TALL = 620;

/** Rides along the line of the week, then steps back to see all of it. */
export function line({ comp, scene, width, height }: Canvas<ReportProps>): void {
  scene.add(new SpaceGrotesk({ weights: ["700"], styles: ["normal"] }), ...hebrew());
  const text = () => word("Space Grotesk", "700");
  const back = new Rect({ width, height });
  const world = new Group();
  scene.add(back, world);
  const posts = DAYS.map(() => {
    const post = new Line({ points: [], strokeWidth: 5, dash: [6, 16], lineCap: "round" });
    world.add(post);
    return post;
  });
  const under = new Line({ points: [], closed: true });
  const path = new Line({ points: [], strokeWidth: 26, lineCap: "round", lineJoin: "round" });
  world.add(under, path);
  const stops = DAYS.map(() => {
    const dot = new Circle({ radius: 25, strokeWidth: 13 });
    const name = text();
    const value = text();
    world.add(dot, name.node, value.node);
    return { dot, name, value };
  });
  const head = new Circle({ radius: 36 });
  world.add(head);

  const owner = text();
  const what = text();
  const sum = text();
  const versus = text();
  scene.add(owner.node, what.node, sum.node, versus.node);

  scene.register((at) => {
    const live = comp.props.get();
    const highest = Math.max(1, ...live.days);
    const best = bestDay(live.days);
    const y = (value: number) => -(value / highest) * TALL;
    /** The height of the line between the days, without corners. */
    const yAt = (place: number) => {
      const i = Math.min(5, Math.max(0, Math.floor(place)));
      const t = place - i;
      const smooth = t * t * (3 - 2 * t);
      const from = y(live.days[i] ?? 0);
      return from + (y(live.days[i + 1] ?? 0) - from) * smooth;
    };
    back.fill(live.background);

    // It hurries to each day, and arrives on the beat.
    let place = 0;
    for (let i = 1; i < 7; i++)
      place += move(at, [dayAt(i) - 14, dayAt(i) + 1], [0, 1], Easing.inOut(Easing.cubic));
    const drawn: number[] = [];
    for (let p = 0; p < place; p += 0.04) drawn.push(p * STEP, yAt(p));
    drawn.push(place * STEP, yAt(place));
    const started = pop(at, dayAt(0) - 6);
    path.points(drawn);
    path.stroke(live.accent);
    path.visible(started > 0);
    under.points([0, 900, ...drawn, place * STEP, 900]);
    under.fill(live.accent);
    under.opacity(0.2 * started);
    head.position({ x: place * STEP, y: yAt(place) });
    head.fill(live.ink);
    const out = move(at, [ENDING - 4, ENDING + 26], [0, 1], Easing.inOut(Easing.cubic));
    head.scale({ x: started * (1 - out), y: started * (1 - out) });

    const near = 1.15;
    const far = (width - 170) / (6 * STEP);
    const scale = near + (far - near) * out;
    const look = {
      x: place * STEP * (1 - out) + 3 * STEP * out,
      y: yAt(place) * (1 - out) + (-TALL / 2) * out,
    };
    const aim = {
      x: interpolate(place, [0, 6], [0.36, 0.6], clamp) * width * (1 - out) + (width / 2) * out,
      y: 800 * (1 - out) + 620 * out,
    };
    // The far picture is stretched up, or the line would be flat.
    const lift = scale * (1 + 2.1 * out);
    world.scale({ x: scale, y: lift });
    world.position({ x: aim.x - look.x * scale, y: aim.y - look.y * lift });

    path.strokeWidth(26 * (1 + 2.2 * out));
    stops.forEach(({ dot, name, value }, i) => {
      const enter = pop(at, dayAt(i), 260, 13);
      const amount = live.days[i] ?? 0;
      const here = { x: i * STEP, y: y(amount) };
      const flip = scale / lift;
      dot.setAttrs({ ...here, fill: i === best ? live.ink : live.background, stroke: live.ink });
      const round = enter * (1 + 2.2 * out);
      dot.scale({ x: round, y: round * flip });
      posts[i]?.setAttrs({
        points: [here.x, here.y + 60, here.x, 900],
        stroke: live.ink,
        opacity: 0.35 * enter * (1 - out),
      });
      const size = 150 * enter * (1 + 1.1 * out);
      const { width: long } = value.set({
        text: count(amount * Math.min(1, enter)),
        size,
        fill: i === best ? live.accent : live.ink,
      });
      value.node.scale({ x: size / 100, y: (size / 100) * flip });
      // From far away, a long number at either end has to stay in the frame.
      const inside = Math.min(6 * STEP + 60 / far - long, Math.max(-60 / far, here.x - long / 2));
      value.node.position({
        x: here.x - long / 2 + (inside - (here.x - long / 2)) * out,
        y: here.y - (size * 1.25 + 30) * flip,
      });
      const small = 64 * enter * (1 + 2.6 * out);
      const { width: long2 } = name.set({
        text: out > 0.5 ? (DAYS[i] ?? "").slice(0, 1) : (DAYS[i] ?? ""),
        size: small,
        fill: live.ink,
      });
      name.node.scale({ x: small / 100, y: (small / 100) * flip });
      const low = here.y + 60;
      name.node.position({ x: here.x - long2 / 2, y: low + (90 - low) * out });
      value.node.opacity(1 - out * (i === best ? 0 : 1));
    });

    const intro = move(at, [dayAt(0) - 14, dayAt(0)], [0, 1], Easing.inOut(Easing.cubic));
    owner.set({
      text: live.owner,
      size: 170 - 90 * intro,
      fill: live.ink,
      x: 50 - (1 - pop(at, 0)) * 1200,
      y: 480 - 420 * intro,
      within: width - 100,
    });
    what.set({
      text: `This week in ${live.what}`,
      size: 76 - 28 * intro,
      fill: live.accent,
      x: 54 - (1 - pop(at, 8)) * 1200,
      y: 690 - 540 * intro,
      within: width - 100,
    });
    const enter = pop(at, ENDING + beat(1), 170, 15);
    sum.set({
      text: count(total(live.days) * move(at, [ENDING + beat(1), ENDING + beat(3)])),
      size: 270,
      fill: live.ink,
      x: 46,
      y: 1020 + (1 - enter) * 500,
      within: width - 100,
    });
    versus.set({
      text: change(total(live.days), live.before),
      size: 66,
      fill: live.accent,
      x: 54,
      y: 1262 + (1 - pop(at, ENDING + beat(2))) * 400,
      within: width - 100,
    });
  });
}
