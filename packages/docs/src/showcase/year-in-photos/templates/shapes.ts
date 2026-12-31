import { Easing, Group, Rect } from "@smoove/core";
import DelaGothicOne from "@smoove/google-fonts/dela-gothic-one";
import { bigLines } from "../../big-lines";
import { type Canvas, cover, hebrew, move, pop, word } from "../../kit";
import { bar, type Cell, cells, photoAt } from "../plan";
import type { YearProps } from "../presets";

type Pen = Pick<
  CanvasRenderingContext2D,
  "moveTo" | "lineTo" | "arc" | "ellipse" | "rect" | "closePath"
>;
type Shape = (pen: Pen, x: number, y: number, w: number, h: number) => void;

/** Every shape is drawn around its middle. */
const SHAPES: Shape[] = [
  (pen, x, y, w, h) => pen.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2),
  // An arch
  (pen, x, y, w, h) => {
    pen.moveTo(x - w / 2, y + h / 2);
    pen.lineTo(x - w / 2, y - h / 2 + w / 2);
    pen.arc(x, y - h / 2 + w / 2, w / 2, Math.PI, 0);
    pen.lineTo(x + w / 2, y + h / 2);
    pen.closePath();
  },
  // A diamond
  (pen, x, y, w, h) => {
    pen.moveTo(x, y - h * 0.62);
    pen.lineTo(x + w * 0.62, y);
    pen.lineTo(x, y + h * 0.62);
    pen.lineTo(x - w * 0.62, y);
    pen.closePath();
  },
  // A leaf
  (pen, x, y, w, h) => {
    const r = Math.min(w, h) / 2;
    pen.moveTo(x - w / 2, y - h / 2);
    pen.lineTo(x + w / 2 - r, y - h / 2);
    pen.arc(x + w / 2 - r, y - h / 2 + r, r, -Math.PI / 2, 0);
    pen.lineTo(x + w / 2, y + h / 2);
    pen.lineTo(x - w / 2 + r, y + h / 2);
    pen.arc(x - w / 2 + r, y + h / 2 - r, r, Math.PI / 2, Math.PI);
    pen.closePath();
  },
];

/** A shape cut from color opens on every bar, with the next photo behind it. */
export function shapes({ comp, scene, props, width, height }: Canvas<YearProps>): void {
  scene.add(new DelaGothicOne({ weights: ["400"], styles: ["normal"] }), ...hebrew());
  const { photos } = props;
  const end = photoAt(photos.length);

  const back = new Rect({ width, height });
  scene.add(back);
  const titles = Array.from({ length: 4 }, () => word("Dela Gothic One"));
  scene.add(...titles.map(({ node }) => node));

  /** A window of one shape. Its size is set on every frame. */
  const opening = (shape: Shape) => {
    const now = { x: 0, y: 0, w: 0, h: 0 };
    const node = new Group({ clipFunc: (pen: Pen) => shape(pen, now.x, now.y, now.w, now.h) });
    return { node, now };
  };

  const layers = photos.map((src, i) => {
    const shape = SHAPES[i % SHAPES.length] as Shape;
    const rim = opening(shape);
    const fill = new Rect({ width, height });
    rim.node.add(fill);
    const hole = opening(shape);
    const picture = cover(src, width, height);
    picture.origin("center");
    hole.node.add(picture);
    scene.add(rim.node, hole.node);
    return { rim, fill, hole, picture, at: photoAt(i) };
  });

  // The ending: every photo again, each in its own shape
  const wall = new Rect({ width, height });
  scene.add(wall);
  const box = { width: width - 100, height: height - 620 };
  const tiles = cells(photos.length, box, 26).map((cell: Cell, i) => {
    const tile = opening(SHAPES[i % SHAPES.length] as Shape);
    const picture = cover(photos[i] ?? "", cell.width, cell.height);
    picture.position({ x: 50 + cell.x, y: 540 + cell.y });
    tile.node.add(picture);
    scene.add(tile.node);
    return { tile, cell };
  });
  const last = Array.from({ length: 4 }, () => word("Dela Gothic One"));
  const year = word("Dela Gothic One");
  scene.add(year.node, ...last.map(({ node }) => node));

  scene.register((at) => {
    const live = comp.props.get();
    back.fill(live.background);

    const { lines, size } = bigLines(live.title, titles[0]?.widthOf ?? (() => 1), {
      width: width - 110,
      height: 1300,
    });
    const large = Math.min(size, 380);
    titles.forEach((line, i) => {
      const enter = pop(at, i * 10, 160, 13);
      line.set({
        text: lines[i] ?? "",
        size: large,
        fill: live.ink,
        x: 55 + (1 - enter) * (i % 2 === 0 ? -width : width),
        y: height / 2 - (large * lines.length * 1.05) / 2 + i * large * 1.05,
      });
    });

    layers.forEach(({ rim, fill, hole, picture, at: start }, i) => {
      const next = layers[i + 1]?.at ?? end;
      const seen = at >= start - 10 && at < next + 26;
      rim.node.visible(seen);
      hole.node.visible(seen);
      if (!seen) return;
      // A small shape pops up on the beat before, and opens on the bar.
      const peek = pop(at, start - 10, 260, 16) * 0.42;
      const open = move(at, [start + 6, start + 30], [0, 1], Easing.inOut(Easing.cubic));
      const place = (now: { x: number; y: number; w: number; h: number }, extra: number) => {
        const grow = peek + open * 2.6 + extra;
        Object.assign(now, {
          x: width / 2,
          y: height / 2,
          w: width * grow,
          h: width * 1.25 * grow,
        });
      };
      fill.fill(i % 2 === 0 ? live.accent : live.ink);
      place(rim.now, 0.1 * pop(at, start - 10) + 0.5 * move(at, [start, start + 18]));
      place(hole.now, 0);
      const zoom = move(at, [start - 10, next + 26], [1.3, 1.02], Easing.linear);
      picture.scale({ x: zoom, y: zoom });
      picture.rotation((1 - open) * (i % 2 === 0 ? 6 : -6));
    });

    const drop = move(at, [end - 2, end + 14], [0, 1], Easing.inOut(Easing.cubic));
    wall.visible(at >= end - 2);
    wall.fill(live.background);
    wall.y(height * (1 - drop));
    const closing = bigLines(live.title, last[0]?.widthOf ?? (() => 1), {
      width: width - 110,
      height: 270,
    });
    last.forEach((line, i) => {
      const enter = pop(at, end + 10 + i * 5, 180, 15);
      const each = Math.min(closing.size, 190);
      line.set({
        text: closing.lines[i] ?? "",
        size: each,
        fill: live.ink,
        x: 55,
        y: 480 - each * 1.05 * (closing.lines.length - i) - (1 - enter) * 600,
      });
      line.node.visible(at >= end + 10);
    });
    year.set({
      text: live.year,
      size: 64,
      fill: live.ink,
      x: 58,
      y: 90 - (1 - pop(at, end + 24)) * 300,
    });
    year.node.visible(at >= end + 10);
    tiles.forEach(({ tile, cell }, i) => {
      const enter = pop(at, end + 14 + i * 3, 170, 13);
      const breathe = 1 + 0.035 * Math.sin(((at - end) / bar(1)) * Math.PI * 2 + i * 1.3);
      tile.node.visible(at >= end + 14 + i * 3);
      Object.assign(tile.now, {
        x: 50 + cell.x + cell.width / 2,
        y: 540 + cell.y + cell.height / 2,
        w: cell.width * enter * breathe,
        h: Math.max(cell.height, i % SHAPES.length === 1 ? cell.width / 2 : 0) * enter * breathe,
      });
    });
  });
}
