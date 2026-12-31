import { Circle, Easing, Group, Rect, random } from "@smoove/core";
import Caprasimo from "@smoove/google-fonts/caprasimo";
import { bigLines } from "../../big-lines";
import { type Canvas, cover, hebrew, move, pop, word } from "../../kit";
import { bar, cells, photoAt } from "../plan";
import type { YearProps } from "../presets";

const FACE = 820;
const EDGE = 44;
const FOOT = 170;

/** Photos drop on a table one by one, and get laid out side by side at the end. */
export function prints({ comp, scene, props, width, height }: Canvas<YearProps>): void {
  scene.add(new Caprasimo({ weights: ["400"], styles: ["normal"] }), ...hebrew());
  const { photos } = props;
  const end = photoAt(photos.length);

  const back = new Rect({ width, height });
  const sun = new Circle({ x: width / 2, y: height * 0.52, radius: 100 });
  scene.add(back, sun);

  const year = word("Caprasimo");
  const titles = Array.from({ length: 4 }, () => word("Caprasimo"));
  scene.add(year.node, ...titles.map(({ node }) => node));

  const r = random("prints");
  const places = cells(photos.length, { width: width - 120, height: height - 640 }, 28);
  const cards = photos.map((src, i) => {
    const card = new Group();
    const shade = new Rect({
      x: -FACE / 2 - EDGE + 14,
      y: -FACE / 2 - EDGE + 22,
      width: FACE + EDGE * 2,
      height: FACE + EDGE + FOOT,
      fill: "#000000",
      opacity: 0.16,
    });
    const paper = new Rect({
      x: -FACE / 2 - EDGE,
      y: -FACE / 2 - EDGE,
      width: FACE + EDGE * 2,
      height: FACE + EDGE + FOOT,
      fill: "#fffdf8",
    });
    const picture = cover(src, FACE, FACE);
    picture.position({ x: -FACE / 2, y: -FACE / 2 });
    const number = word("Caprasimo");
    card.add(shade, paper, picture, number.node);
    scene.add(card);
    return {
      card,
      number,
      at: photoAt(i),
      from: { x: width * r.range(0.1, 0.9), y: height * 1.3, turn: r.range(-60, 60) },
      rest: {
        x: width / 2 + r.range(-50, 50),
        y: height * 0.53 + r.range(-70, 70),
        turn: (i % 2 === 0 ? 1 : -1) * r.range(3, 10),
      },
      place: places[i] ?? { x: 0, y: 0, width: 1, height: 1 },
      tilt: r.range(-4, 4),
    };
  });

  scene.register((at) => {
    const live = comp.props.get();
    back.fill(live.background);
    sun.fill(live.accent);
    sun.radius(120 + 560 * pop(at, 0, 90, 14) + 70 * pop(at, end, 90, 14));

    // The title fills the start, then sits above the photos
    const up = move(at, [photoAt(0) - 8, photoAt(0) + 10], [0, 1], Easing.inOut(Easing.cubic));
    const box = { width: width - 160, height: 760 };
    const { lines, size } = bigLines(live.title, titles[0]?.widthOf ?? (() => 1), box);
    const large = Math.min(size, 330);
    const one = Math.min(large, (width - 160) / (titles[0]?.widthOf(live.title) || 1), 150);
    titles.forEach((line, i) => {
      const text = lines[i] ?? "";
      line.set({
        text,
        size: large,
        fill: live.ink,
        x: width / 2,
        y: height * 0.52 - (large * lines.length) / 2 + i * large * 1.02,
        align: "center",
      });
      const enter = pop(at, 6 + i * 8, 200, 13);
      line.node.y(line.node.y() + (1 - enter) * 900 - up * height);
    });
    year.set({
      text: at < photoAt(0) + 4 ? live.year : live.title,
      size: at < photoAt(0) + 4 ? 90 : one,
      fill: live.ink,
      x: width / 2,
      y:
        at < photoAt(0) + 4
          ? 190 - up * 400
          : 190 - move(at, [photoAt(0) + 4, photoAt(0) + 18], [400, 0]),
      align: "center",
    });

    for (const { card, number, at: start, from, rest, place, tilt } of cards) {
      card.visible(at >= start - 6);
      const land = pop(at, start - 6, 150, 15);
      const spreadOut = pop(at, end + cards.length * 2 - (start / 51) * 2, 90, 14);
      const fits = Math.min(place.width / (FACE + EDGE * 2), place.height / (FACE + EDGE + FOOT));
      const x = from.x + (rest.x - from.x) * land;
      const y = from.y + (rest.y - from.y) * land;
      const turn = from.turn + (rest.turn - from.turn) * land;
      const goal = {
        x: 60 + place.x + place.width / 2,
        y: 400 + place.y + place.height / 2 - (FOOT - EDGE) * fits * 0.5,
      };
      card.position({ x: x + (goal.x - x) * spreadOut, y: y + (goal.y - y) * spreadOut });
      card.rotation(turn + (tilt - turn) * spreadOut);
      const scale = 1.25 - 0.25 * land;
      const sway = 1 + 0.03 * Math.sin((at - end) / 12) * move(at, [end + 40, end + 70]);
      card.scale({
        x: (scale + (fits - scale) * spreadOut) * sway,
        y: (scale + (fits - scale) * spreadOut) * sway,
      });
      number.set({
        text: `${cards.findIndex((other) => other.card === card) + 1} of ${cards.length}`,
        size: 74,
        fill: "#3a3630",
        x: 0,
        y: FACE / 2 + 42,
        align: "center",
      });
    }
    sun.scaleX(1 + 0.02 * Math.sin(at / bar(0.5)));
  });
}
