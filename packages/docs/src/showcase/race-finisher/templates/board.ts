import { Circle, Easing, Group, Rect } from "@smoove/core";
import Doto from "@smoove/google-fonts/doto";
import { type Canvas, hebrew, move, pop, word } from "../../kit";
import { clockAt, formatTime, ordinal, paceOf, placeOf, splitsOf } from "../logic";
import type { RaceProps } from "../presets";
import { beat, covered, FINISH, START } from "../timing";

const ROWS = 9;
const COLUMNS = 24;
const LAMPS = { x: 48, y: 27 };

/** A stadium board. Every split lights up its own row as the runner passes. */
export function board({ comp, scene, width, height }: Canvas<RaceProps>): void {
  scene.add(new Doto({ weights: ["900"], styles: ["normal"] }), ...hebrew());
  const text = () => word("Doto", "900");
  scene.add(new Rect({ width, height, fill: "#0a0a0b" }));
  // Lamps that are off
  const tint = new Rect({ width, height, opacity: 0.16 });
  scene.add(tint);

  const table = new Group();
  scene.add(table);
  const rows = Array.from({ length: ROWS }, () => {
    const row = { km: text(), time: text(), pace: text() };
    const cells = Array.from({ length: COLUMNS }, () => new Rect({ cornerRadius: 5 }));
    table.add(...cells, row.km.node, row.time.node, row.pace.node);
    return { ...row, cells };
  });

  const strip = new Rect({ width, height: 190 });
  const name = text();
  const nameAgain = text();
  scene.add(strip, name.node, nameAgain.node);

  // The last picture: a wall of lamps that turns on from the middle
  const wall = new Group();
  const dark = new Rect({ width, height, fill: "#0a0a0b" });
  scene.add(dark);
  const lamps = Array.from({ length: LAMPS.x * LAMPS.y }, (_, i) => {
    const x = (i % LAMPS.x) * 40 + 20;
    const y = Math.floor(i / LAMPS.x) * 40 + 20;
    const lamp = new Circle({ x, y, radius: 15 });
    wall.add(lamp);
    return { lamp, far: Math.hypot(x - width / 2, y - height / 2) };
  });
  scene.add(wall);
  const plate = new Rect({ fill: "#0a0a0b", cornerRadius: 30 });
  const big = text();
  const place = text();
  scene.add(plate, big.node, place.node);

  scene.register((at) => {
    const live = comp.props.get();
    const splits = splitsOf(live);
    const share = covered(at);
    tint.fill(live.background);

    const slowest = Math.max(
      ...splits.map(({ km, seconds }, i) => seconds / (km - (splits[i - 1]?.km ?? 0))),
    );
    const fastest = Math.min(
      ...splits.map(({ km, seconds }, i) => seconds / (km - (splits[i - 1]?.km ?? 0))),
    );
    const top = 250;
    const pitch = (height - top - 40) / splits.length;
    const size = Math.min(76, pitch * 0.86);
    rows.forEach(({ km, time, pace, cells }, i) => {
      const split = splits[i];
      const before = splits[i - 1]?.km ?? 0;
      for (const line of [km, time, pace]) line.node.visible(split !== undefined);
      if (!split) {
        for (const cell of cells) cell.visible(false);
        return;
      }
      const passed = START + (split.km / live.km) * (FINISH - START);
      const lit = at >= passed;
      const blink = lit && at < passed + 12 && Math.floor((at - passed) / 3) % 2 === 1;
      const y = top + i * pitch + (pitch - size) / 2;
      const color = blink ? "#ffffff" : lit ? live.accent : "#4a4a4f";
      km.set({ text: `${split.km}`, size, fill: color, x: 250, within: 215, y, align: "right" });
      time.set({
        text: lit ? formatTime(split.total) : "-:--",
        size,
        fill: lit ? "#ffffff" : "#4a4a4f",
        x: 640,
        y,
        align: "right",
      });
      const own = split.seconds / (split.km - before);
      pace.set({
        text: lit ? formatTime(own) : "",
        size,
        fill: color,
        x: width - 70,
        y,
        align: "right",
      });
      // A longer bar is a faster part.
      const speed = 0.35 + 0.65 * (1 - (own - fastest) / (slowest - fastest || 1));
      const inside = Math.min(1, Math.max(0, (share * live.km - before) / (split.km - before)));
      cells.forEach((cell, c) => {
        const on = c < COLUMNS * speed * inside;
        cell.visible(true);
        cell.setAttrs({
          x: 730 + c * 36,
          y: y + size * 0.12,
          width: 28,
          height: size * 0.76,
          fill: on ? (blink ? "#ffffff" : live.accent) : "#1d1d20",
        });
      });
    });

    // The name runs across the top like on a ticker.
    strip.fill(live.accent);
    const words = `${live.name}  ${live.bib}  ${live.race}  `.toUpperCase();
    const long = name.widthOf(words) * 170;
    const slide = -((at * 8) % long);
    name.set({ text: words, size: 170, fill: "#0a0a0b", x: slide, y: 10 });
    nameAgain.set({
      text: long < width ? words.repeat(3) : words,
      size: 170,
      fill: "#0a0a0b",
      x: slide + long,
      y: 10,
    });

    const end = at >= FINISH;
    wall.visible(end);
    // The board goes dark once the wall covers it.
    dark.visible(at >= FINISH + 8);
    plate.visible(at >= FINISH + 8);
    big.node.visible(at >= FINISH + 8);
    place.node.visible(at >= FINISH + beat(2));
    if (!end) return;
    const reach = move(at, [FINISH, FINISH + 26], [0, 1300], Easing.linear);
    for (const { lamp, far } of lamps) {
      const wave = Math.sin(far / 70 - (at - FINISH) / 4);
      const on = far < reach;
      lamp.fill(!on ? "#0a0a0b" : wave > 0.2 ? live.accent : live.background);
      lamp.radius(on ? 13 + 5 * wave : 17);
    }
    const land = pop(at, FINISH + 8, 220, 14);
    const time =
      at < FINISH + 20
        ? formatTime(clockAt(splits, 0.97 + 0.03 * ((at - FINISH - 8) / 12)))
        : formatTime(live.seconds);
    const { width: wide, size: tall } = big.set({
      text: time,
      size: 480,
      fill: "#ffffff",
      x: width / 2,
      y: 250,
      align: "center",
      within: 1560,
    });
    big.node.scale({ x: (tall / 100) * land, y: (tall / 100) * land });
    big.node.position({ x: width / 2 - (wide / 2) * land, y: 480 - (tall / 2) * land });
    const line = `${ordinal(placeOf(live))} of ${live.runners.toLocaleString("en-US")}  ${paceOf(live.seconds, live.km)} / km`;
    place.set({
      text: line,
      size: 100,
      fill: live.accent,
      x: width / 2,
      y: 760,
      align: "center",
      within: 1500,
    });
    plate.setAttrs({
      x: width / 2 - 840 * land,
      y: 540 - 390 * land,
      width: 1680 * land,
      height: 780 * land,
    });
  });
}
