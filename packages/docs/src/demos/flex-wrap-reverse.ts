import { Block, Composition, Easing, interpolate, Rect, Sequence, Text } from "@smoove/core";

/**
 * The same five tiles in two Blocks that get narrower together. With "wrap" a
 * new line goes below the first one. With "wrap-reverse" it goes above.
 */
const width = 960;
const height = 540;
const fps = 60;

const wide = 390;
const narrow = 214;

const comp = new Composition({
  id: "flex-wrap-reverse",
  fps,
  durationInFrames: fps * 7,
  width,
  height,
  loop: true,
});

const seq = new Sequence();
seq.add(new Rect({ width, height, fill: "#0d1117" }));

const panels = (["wrap", "wrap-reverse"] as const).map((flexWrap, i) => {
  const x = 60 + i * 450;
  seq.add(
    new Text({
      x,
      y: 24,
      width: wide,
      text: `"${flexWrap}"`,
      fontSize: 32,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fill: "#9da7b3",
    }),
  );

  const panel = new Block({
    x,
    y: 80,
    width: wide,
    flexWrap,
    gap: 14,
    padding: 16,
    cornerRadius: 20,
    background: "#161b22",
    borderSize: 2,
    borderColor: "#30363d",
  });
  ["#4ea1ff", "#ffd166", "#39c6c0", "#f78166", "#c297ff"].forEach((background, n) => {
    const tile = new Block({
      width: 78,
      height: 78,
      cornerRadius: 14,
      background,
      justifyContent: "center",
      alignItems: "center",
    });
    tile.add(
      new Text({
        text: String(n + 1),
        fontSize: 40,
        fontFamily: "Inter, system-ui, sans-serif",
        fontStyle: "bold",
        fill: "#0d1117",
      }),
    );
    panel.add(tile);
  });
  seq.add(panel);
  return panel;
});

seq.register((frame) => {
  const w = interpolate(frame, [60, 180, 240, 360], [wide, narrow, narrow, wide], {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  for (const panel of panels) panel.width(w);
});

comp.add(seq);
export default comp;
