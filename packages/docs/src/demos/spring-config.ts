import {
  Circle,
  Composition,
  Line,
  Rect,
  Sequence,
  type SpringOptions,
  spring,
  Text,
} from "@smoove/core";

/**
 * Five dots start on the same frame and make the same trip, from 0 to 1. Each
 * row passes one different setting to spring(). The right-hand line is the
 * target, so a dot that crosses it is overshooting.
 */
const width = 960;
const height = 540;
const fps = 60;

const start = 480;
const target = 800;

const mono = "ui-monospace, SFMono-Regular, Menlo, monospace";

const comp = new Composition({
  id: "spring-config",
  fps,
  durationInFrames: fps * 3,
  width,
  height,
  loop: true,
});

const seq = new Sequence();
seq.add(new Rect({ width, height, fill: "#0d1117" }));

for (const [x, label] of [
  [start, "0"],
  [target, "1"],
] as const) {
  seq.add(new Line({ points: [x, 56, x, 380], stroke: "#4b5563", strokeWidth: 3 }));
  seq.add(
    new Text({
      x: x - 40,
      y: 14,
      width: 80,
      align: "center",
      text: label,
      fontSize: 32,
      fontFamily: mono,
      fill: "#9da7b3",
    }),
  );
}

const rows: { label: string; fill: string; options: Partial<SpringOptions> }[] = [
  { label: "default", fill: "#9da7b3", options: {} },
  { label: "damping: 30", fill: "#4ea1ff", options: { config: { damping: 30 } } },
  { label: "stiffness: 300", fill: "#ffd166", options: { config: { stiffness: 300 } } },
  { label: "overshootClamping", fill: "#39c6c0", options: { config: { overshootClamping: true } } },
  { label: "reverse", fill: "#f78166", options: { reverse: true } },
];

const dots = rows.map(({ label, fill }, i) => {
  const y = 86 + i * 66;
  seq.add(
    new Text({
      x: 40,
      y: y - 19,
      width: 380,
      text: label,
      fontSize: 32,
      fontFamily: mono,
      fill,
    }),
  );
  const dot = new Circle({ x: start, y, radius: 22, fill });
  seq.add(dot);
  return dot;
});

seq.register((frame) => {
  rows.forEach(({ options }, i) => {
    dots[i]?.x(spring({ frame, fps, delay: 30, from: start, to: target, ...options }));
  });
});

comp.add(seq);
export default comp;
