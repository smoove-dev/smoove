import { Circle, Group, Line, Rect } from "@smoove/core";
import Shrikhand from "@smoove/google-fonts/shrikhand";
import { cover, hebrew, move, pop, word } from "../../kit";
import type { Listening } from "../composition";
import { outNow } from "../lines";

const RAYS = 96;
const DISC = 330;

/** A record turns, and the sound comes out of it as rays. */
export function vinyl({ comp, scene, props, width, height, hear }: Listening): void {
  scene.add(new Shrikhand({ weights: ["400"], styles: ["normal"] }), ...hebrew());
  const back = new Rect({ width, height });
  const glow = new Circle({ x: width / 2, y: 470 });
  scene.add(back, glow);

  const player = new Group({ x: width / 2, y: 470 });
  const rays = Array.from(
    { length: RAYS },
    () => new Line({ points: [], strokeWidth: 11, lineCap: "round" }),
  );
  player.add(...rays);
  const record = new Group();
  record.add(new Circle({ radius: DISC, fill: "#0d0c0f" }));
  const grooves = Array.from({ length: 9 }, (_, i) => {
    const groove = new Circle({ radius: 170 + i * 17, stroke: "#ffffff", strokeWidth: 3 });
    record.add(groove);
    return groove;
  });
  // Light on the record. It turns less than the record, as real light would.
  const shine = new Group({
    clipFunc: (pen: Pick<CanvasRenderingContext2D, "moveTo" | "arc" | "closePath">) => {
      for (const start of [-0.5, Math.PI - 0.5]) {
        pen.moveTo(0, 0);
        pen.arc(0, 0, DISC, start, start + 0.5);
        pen.closePath();
      }
    },
  });
  shine.add(new Circle({ radius: DISC, fill: "#ffffff", opacity: 0.12 }));
  const label = new Group({
    clipFunc: (pen: Pick<CanvasRenderingContext2D, "arc">) => pen.arc(0, 0, 150, 0, Math.PI * 2),
  });
  const picture = cover(props.cover, 300, 300);
  picture.position({ x: -150, y: -150 });
  label.add(picture);
  record.add(label);
  const pin = new Circle({ radius: 13 });
  player.add(record, shine, pin);
  scene.add(player);

  const title = word("Shrikhand");
  const artist = word("Shrikhand");
  scene.add(title.node, artist.node);

  scene.register((at) => {
    const live = comp.props.get();
    const levels = hear(at);
    const bass = ((levels[0] ?? 0) + (levels[1] ?? 0) + (levels[2] ?? 0)) / 3;
    const enter = pop(at, 0, 90, 12);

    back.fill(live.background);
    glow.fill(live.accent);
    glow.opacity(0.16 + 0.12 * bass);
    glow.radius((410 + 150 * bass) * enter);

    rays.forEach((ray, i) => {
      const angle = (i / RAYS) * Math.PI * 2 - Math.PI / 2 + at * 0.004;
      // Up one side and down the other, so both halves mirror each other
      const around = 1 - Math.abs((i / RAYS) * 2 - 1);
      const place = around * (levels.length - 1);
      const low = levels[Math.floor(place)] ?? 0;
      const level = low + ((levels[Math.ceil(place)] ?? 0) - low) * (place % 1);
      const from = DISC + 26 + 10 * bass;
      const to = from + 4 + level ** 0.9 * 130;
      ray.points([
        Math.cos(angle) * from,
        Math.sin(angle) * from,
        Math.cos(angle) * to,
        Math.sin(angle) * to,
      ]);
      ray.stroke(level > 0.72 ? live.ink : live.accent);
    });
    const size = enter * (0.98 + 0.05 * bass);
    player.scale({ x: size, y: size });
    record.rotation(at * 5.2 + (1 - enter) * -200);
    grooves.forEach((groove, i) => {
      groove.opacity(0.07 + 0.35 * (levels[i * 2] ?? 0) ** 2);
    });
    shine.rotation(Math.sin(at / 14) * 5);
    pin.fill(live.background);

    title.set({
      text: live.title,
      size: 128 + 8 * bass,
      fill: live.ink,
      x: width / 2,
      y: 868 + (1 - pop(at, 8)) * 300,
      align: "center",
      within: width - 90,
    });
    artist.set({
      text: outNow(live.artist),
      size: 44,
      fill: live.accent,
      x: width / 2,
      y: 1000 + move(at, [16, 30], [120, 0]),
      align: "center",
      within: width - 120,
    });
  });
}
