import { Easing, Group, Rect } from "@smoove/core";
import BigShoulders from "@smoove/google-fonts/big-shoulders";
import { bigLines } from "../../big-lines";
import { type Canvas, cover, hebrew, kicks, move, pop, word } from "../../kit";
import { bar, photoAt } from "../plan";
import type { YearProps } from "../presets";

const STRIP = 940;
const PICTURE = { width: 720, height: 1040 };
const PITCH = PICTURE.height + 70;
const HOLE = { width: 54, height: 78, pitch: 111 };
const FILM = "#12100e";

/** One roll of film runs through the frame, a photo to every bar. */
export function film({ comp, scene, props, width, height }: Canvas<YearProps>): void {
  scene.add(new BigShoulders({ weights: ["900"], styles: ["normal"] }), ...hebrew());
  const { photos } = props;
  const count = photos.length;
  const end = photoAt(count);

  const back = new Rect({ width, height });
  const camera = new Group({ x: width / 2, y: height / 2 });
  scene.add(back, camera);

  // Two more rolls wait beside the first one, and come into view at the end.
  const rolls = [-1, 0, 1].map((side) => {
    const roll = new Group({ x: side * (STRIP + 60) });
    const base = new Rect({
      x: -STRIP / 2,
      width: STRIP,
      y: -height * 2.4,
      height: height * 4.8,
      fill: FILM,
    });
    const holes = Array.from({ length: 46 }, (_, i) =>
      [-1, 1].map(
        (edge) =>
          new Rect({
            x: edge * (STRIP / 2 - 52) - HOLE.width / 2,
            y: (i - 23) * HOLE.pitch,
            width: HOLE.width,
            height: HOLE.height,
            cornerRadius: 14,
          }),
      ),
    ).flat();
    const perforation = new Group();
    perforation.add(...holes);
    const frames = photos.map((src, i) => {
      const frame = new Group({
        clip: { x: -PICTURE.width / 2, y: -PICTURE.height / 2, ...PICTURE },
      });
      const picture = cover(src, PICTURE.width, PICTURE.height);
      picture.origin("center");
      picture.position({ x: -PICTURE.width / 2, y: -PICTURE.height / 2 });
      frame.add(picture);
      const number = word("Big Shoulders", "900");
      roll.add(frame, number.node);
      return { frame, picture, number, index: i };
    });
    roll.add(base, perforation);
    base.moveToBottom();
    perforation.moveToBottom();
    base.moveToBottom();
    camera.add(roll);
    return { roll, holes, perforation, frames, side };
  });

  const titles = Array.from({ length: 4 }, () => word("Big Shoulders", "900"));
  const year = word("Big Shoulders", "900");
  scene.add(year.node, ...titles.map(({ node }) => node));

  scene.register((at) => {
    const live = comp.props.get();
    back.fill(live.background);

    // Which photo is in the middle. The roll jumps on the bar and settles.
    let place = -1.6;
    place += 1.6 * pop(at, photoAt(0) - 6, 120, 16);
    for (let i = 1; i < count; i++) place += pop(at, photoAt(i) - 4, 170, 17);
    const wide = move(at, [end - 4, end + 34], [0, 1], Easing.inOut(Easing.cubic));
    const run = move(at, [end, end + bar(4)], [0, 5], Easing.inOut(Easing.quad));

    const scale =
      1.04 -
      0.62 * wide +
      0.02 *
        kicks(
          at,
          photos.map((_, i) => photoAt(i)),
        );
    camera.scale({ x: scale, y: scale });
    camera.rotation(-5 + 13 * wide);

    for (const { roll, holes, perforation, frames, side } of rolls) {
      roll.visible(side === 0 || wide > 0);
      const here = side === 0 ? place - run : place + run + side;
      const slide = -here * PITCH;
      perforation.y(((slide % HOLE.pitch) + HOLE.pitch) % HOLE.pitch);
      for (const hole of holes) hole.fill(live.background);
      for (const { frame, picture, number, index } of frames) {
        // The outer rolls go round and round.
        const loop = count * PITCH;
        let y = index * PITCH + slide;
        if (wide > 0) y = ((((y + loop / 2) % loop) + loop) % loop) - loop / 2;
        const seen = Math.abs(y) * scale < height * (0.62 + wide * 0.4) + PITCH * scale * 0.5;
        frame.visible(seen);
        number.node.visible(seen);
        if (!seen) continue;
        frame.y(y);
        const zoom = 1.16 - 0.12 * Math.min(1, Math.max(0, here - index + 0.5));
        picture.scale({ x: zoom, y: zoom });
        number.set({
          text: `${index + 1}`,
          size: 52,
          fill: live.accent,
          x: 0,
          y: y + PICTURE.height / 2 + 9,
          align: "center",
        });
      }
    }

    // Title: first alone, then again over the rolls
    const away = move(at, [photoAt(0) - 10, photoAt(0) + 6], [0, 1], Easing.in(Easing.cubic));
    const back2 = at >= end + 20;
    const { lines, size } = bigLines(live.title.toUpperCase(), titles[0]?.widthOf ?? (() => 1), {
      width: width - 120,
      height: back2 ? 700 : 1300,
    });
    const large = Math.min(size, 560);
    titles.forEach((line, i) => {
      const enter = back2 ? pop(at, end + 24 + i * 6, 220, 15) : pop(at, 2 + i * 9, 220, 15);
      line.set({
        text: lines[i] ?? "",
        size: large * (1.6 - 0.6 * enter),
        fill: back2 ? "#ffffff" : live.accent,
        x: width / 2,
        y: height / 2 - (large * lines.length) / 2 + i * large - (back2 ? 0 : away * height),
        align: "center",
      });
      line.node.opacity(Math.min(1, enter * 1.5));
    });
    year.set({
      text: live.year,
      size: 120,
      fill: live.accent,
      x: width / 2,
      y: height / 2 + (large * lines.length) / 2 + 30 - (back2 ? 0 : away * height),
      align: "center",
    });
    year.node.opacity(back2 ? pop(at, end + 44) : pop(at, 26));
  });
}
