import { Block, Composition, Easing, interpolate, Rect, Sequence, Text } from "@smoove/core";

/**
 * Six tags in one wrapping Block. The updater only changes the Block's width,
 * and the engine moves each tag to the line it fits on. `rowGap` is bigger than
 * `columnGap`, so the lines sit further apart than the tags on them.
 */
const width = 960;
const height = 540;
const fps = 60;

const wide = 840;
const narrow = 400;

const comp = new Composition({
  id: "flex-wrap",
  fps,
  durationInFrames: fps * 7,
  width,
  height,
  loop: true,
});

const seq = new Sequence();
seq.add(new Rect({ width, height, fill: "#0d1117" }));

const caption = new Text({
  x: 60,
  y: 36,
  width: wide,
  text: `width: ${wide}`,
  fontSize: 32,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fill: "#9da7b3",
});
seq.add(caption);

const tags = new Block({
  x: 60,
  y: 96,
  width: wide,
  flexWrap: "wrap",
  rowGap: 32,
  columnGap: 10,
  padding: 20,
  cornerRadius: 20,
  background: "#161b22",
  borderSize: 2,
  borderColor: "#30363d",
});

const labels = [
  { text: "layout", fill: "#4ea1ff" },
  { text: "animation", fill: "#ffd166" },
  { text: "typography", fill: "#39c6c0" },
  { text: "video", fill: "#f78166" },
  { text: "canvas", fill: "#c297ff" },
  { text: "audio", fill: "#80ffdb" },
];
for (const { text, fill } of labels) {
  const tag = new Block({ padding: [8, 18], cornerRadius: 12, background: fill });
  tag.add(
    new Text({
      text,
      fontSize: 34,
      fontFamily: "Inter, system-ui, sans-serif",
      fontStyle: "bold",
      fill: "#0d1117",
    }),
  );
  tags.add(tag);
}
seq.add(tags);

seq.register((frame) => {
  const w = interpolate(frame, [60, 180, 240, 360], [wide, narrow, narrow, wide], {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  tags.width(w);
  caption.setText(`width: ${Math.round(w)}`);
});

comp.add(seq);
export default comp;
