import { Circle, Easing, Group, Rect, random } from "@smoove/core";
import AlfaSlabOne from "@smoove/google-fonts/alfa-slab-one";
import { type Canvas, hebrew, kicks, move, pop, word } from "../../kit";
import { clockAt, formatTime, ordinal, paceOf, placeOf, splitsOf } from "../logic";
import type { RaceProps } from "../presets";
import { beat, covered, FINISH, START } from "../timing";

const BIB = { width: 1180, height: 800 };
const PAPER = "#fdfcf7";

/** The number on the runner's chest bounces along, then turns over to show the time. */
export function bib({ comp, scene, width, height }: Canvas<RaceProps>): void {
  scene.add(new AlfaSlabOne({ weights: ["400"], styles: ["normal"] }), ...hebrew());
  const text = () => word("Alfa Slab One");

  const back = new Rect({ width, height });
  scene.add(back);
  // The road rushes past behind the runner
  const r = random("road");
  const lines = Array.from({ length: 26 }, (_, i) => {
    const node = new Rect({
      height: r.range(8, 34),
      cornerRadius: 17,
      opacity: r.range(0.25, 0.9),
    });
    scene.add(node);
    return {
      node,
      y: (i / 26) * height + r.range(-10, 20),
      long: r.range(180, 760),
      speed: r.range(34, 80),
      from: r.range(0, 3000),
    };
  });

  const card = new Group();
  const shade = new Rect({
    x: -BIB.width / 2 + 18,
    y: 26,
    ...BIB,
    fill: "#000000",
    opacity: 0.2,
    cornerRadius: 20,
  });
  const paper = new Rect({ x: -BIB.width / 2, y: 0, ...BIB, fill: PAPER, cornerRadius: 20 });
  const band = new Rect({
    x: -BIB.width / 2,
    y: 0,
    width: BIB.width,
    height: 150,
    cornerRadius: [20, 20, 0, 0],
  });
  const foot = new Rect({
    x: -BIB.width / 2,
    y: BIB.height - 150,
    width: BIB.width,
    height: 150,
    cornerRadius: [0, 0, 20, 20],
  });
  const top = text();
  const middle = text();
  const under = text();
  const bottom = text();
  card.add(shade, paper, band, foot, top.node, middle.node, under.node, bottom.node);
  for (const x of [-1, 1]) {
    for (const y of [0.5, 5.8]) {
      card.add(
        new Circle({ x: x * (BIB.width / 2 - 48), y: y * 130 + 10, radius: 17, fill: "#1a1a1a" }),
        new Circle({ x: x * (BIB.width / 2 - 48), y: y * 130 + 10, radius: 8, fill: "#d7d7d7" }),
      );
    }
  }
  scene.add(card);

  const bits = Array.from({ length: 150 }, () => {
    const node = new Rect({
      width: r.range(16, 34),
      height: r.range(10, 24),
      offsetX: 10,
      offsetY: 8,
    });
    scene.add(node);
    return {
      node,
      x: r.range(-26, 26),
      up: r.range(20, 52),
      turn: r.range(-16, 16),
      flip: r.range(0.1, 0.35),
      late: r.int(0, 14),
      color: r.int(0, 2),
    };
  });

  scene.register((at) => {
    const live = comp.props.get();
    const splits = splitsOf(live);
    const share = covered(at);
    const running = at < FINISH;
    back.fill(live.background);

    // Full speed until the line, then it runs out
    const after = Math.max(0, at - FINISH);
    const travelled = Math.min(at, FINISH) + 26 * (1 - Math.exp(-after / 26));
    for (const { node, y, long, speed, from } of lines) {
      const room = width + long;
      const x = (((from - travelled * speed) % room) + room) % room;
      node.setAttrs({ x: x - long, y, width: long, fill: live.accent });
    }

    // Two steps to a beat. The bib hangs from its top pins, so it swings.
    const energy = move(at, [START - 10, START + 10]) * (running ? 1 : Math.exp(-after / 10));
    const enter = pop(at, 0, 90, 11);
    const step = (at / 9) * Math.PI;
    card.position({
      x: width / 2 + Math.sin(step / 2) * 26 * energy,
      y: 140 - Math.abs(Math.sin(step / 2)) * 58 * energy - (1 - enter) * 1100,
    });
    card.rotation(Math.sin(step / 2) * 3.4 * energy + (1 - enter) * 14 - 2);
    // It turns over at the finish.
    const turn = move(at, [FINISH - 5, FINISH + 13], [0, 1], Easing.inOut(Easing.quad));
    const back2 = turn > 0.5;
    const push = 1 + 0.05 * kicks(at, [FINISH + 13, FINISH + beat(2), FINISH + beat(4)]);
    card.scale({ x: Math.max(0.02, Math.abs(Math.cos(turn * Math.PI))) * push, y: push });

    band.fill(live.accent);
    paper.fill(back2 ? live.accent : PAPER);
    foot.fill(live.accent);
    const dark = isPale(live.background) ? live.ink : live.background;
    const onBand = dark;
    const room = BIB.width - 200;
    top.set({
      text: live.race,
      size: 78,
      fill: onBand,
      x: 0,
      y: 36,
      align: "center",
      within: room,
    });
    const main = back2 ? formatTime(live.seconds) : String(live.bib);
    const { size } = middle.set({
      text: main,
      size: 440,
      fill: live.background,
      align: "center",
      within: BIB.width - 110,
    });
    middle.set({
      text: main,
      size: 440,
      fill: dark,
      x: 0,
      y: (back2 ? 335 : 385) - size / 2,
      align: "center",
      within: BIB.width - 110,
    });
    const count = running
      ? `${(share * live.km).toFixed(1)} km   ${formatTime(clockAt(splits, share))}`
      : "";
    under.set({
      text: back2
        ? `${ordinal(placeOf(live))} of ${live.runners.toLocaleString("en-US")},  ${paceOf(live.seconds, live.km)} / km`
        : "",
      size: 66,
      fill: dark,
      x: 0,
      y: 545,
      align: "center",
      within: room,
    });
    bottom.set({
      text: at < START || back2 ? live.name : count,
      size: 84,
      fill: onBand,
      x: 0,
      y: BIB.height - 120,
      align: "center",
      within: room,
    });

    for (const { node, x, up, turn: spin, flip, late, color } of bits) {
      const t = at - FINISH - 6 - late;
      node.visible(t >= 0);
      if (t < 0) continue;
      // Thrown from below, slowed down by the air, then falling
      const air = 26 * (1 - Math.exp(-t / 26));
      node.setAttrs({
        x: width / 2 + x * 1.7 * air,
        y: height + 40 - up * 1.35 * air + 0.075 * t * t,
        rotation: t * spin,
        scaleY: Math.cos(t * flip),
        fill: [live.accent, live.ink, PAPER][color],
      });
    }
  });
}

/** Too light to read on the paper. */
function isPale(color: string): boolean {
  const parts = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
  return parts.reduce((sum, part) => sum + part, 0) > 520;
}
