import {
  Circle,
  Composition,
  Easing,
  Group,
  interpolate,
  Rect,
  Sequence,
  Text,
} from "@smoove/core";

/**
 * A needle 8 pixels wide and 120 tall, drawn larger. Its `origin` is halfway across and 110 pixels down, and the dot marks that
 * point. The short end below the dot swings the other way.
 */
const width = 960;
const height = 540;
const fps = 60;

const comp = new Composition({
  id: "origin-needle",
  fps,
  durationInFrames: fps * 4,
  width,
  height,
  loop: true,
});

const seq = new Sequence();
seq.add(new Rect({ width, height, fill: "#0d1117" }));

// The group's 0, 0 is the point the needle turns around.
const gauge = new Group({ x: width / 2, y: 352, scale: { x: 2.2, y: 2.2 } });

// Marks around the path of the tip. Each one turns around that point too.
for (let angle = -60; angle <= 60; angle += 20) {
  gauge.add(
    new Rect({
      x: -1,
      y: -124,
      width: 2,
      height: 8,
      fill: "#6b7280",
      origin: ["50%", 124],
      rotation: angle,
    }),
  );
}

const needle = new Rect({
  x: -4,
  y: -110,
  width: 8,
  height: 120,
  cornerRadius: 4,
  fill: "#ffd166",
  origin: ["50%", 110],
});
gauge.add(needle);
gauge.add(new Circle({ radius: 3, fill: "#1f6feb" }));
seq.add(gauge);

seq.add(
  new Text({
    y: 20,
    width,
    align: "center",
    text: 'origin: ["50%", 110]',
    fontSize: 34,
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fill: "#4ea1ff",
  }),
);

seq.register((frame) => {
  needle.rotation(
    interpolate(frame, [0, 60, 180, 240], [0, -60, 60, 0], {
      easing: Easing.inOut(Easing.sin),
    }),
  );
});

comp.add(seq);
export default comp;
