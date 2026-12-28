import { Block, Composition, Flex, type Origin, Sequence, spring, Text } from "@smoove/core";

/**
 * Three cards in a row pop in on the same spring, five frames apart. Each one
 * grows and turns around a different `origin`, and the row never moves.
 */
const width = 1280;
const height = 720;
const fps = 60;

const comp = new Composition({
  id: "spring-origin",
  fps,
  durationInFrames: fps * 3,
  width,
  height,
  loop: true,
});

const cards: { origin: Origin; fill: string }[] = [
  { origin: "top left", fill: "#4ea1ff" },
  { origin: "center", fill: "#ffd166" },
  { origin: "bottom right", fill: "#39c6c0" },
];

const seq = new Sequence();
const row = new Flex({
  width,
  height,
  gap: 60,
  justifyContent: "center",
  alignItems: "center",
});

const nodes = cards.map(({ origin, fill }) => {
  const card = new Block({
    width: 300,
    height: 300,
    cornerRadius: 28,
    background: fill,
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    origin,
  });
  card.add(
    new Text({
      text: String(origin),
      align: "center",
      fontSize: 40,
      fontFamily: "Inter, system-ui, sans-serif",
      fontStyle: "bold",
      fill: "#0d1117",
    }),
  );
  row.add(card);
  return card;
});

seq.add(row);

seq.register((frame) => {
  nodes.forEach((card, i) => {
    const enter = spring({ frame, fps, delay: 10 + i * 10 });
    const leave = spring({ frame, fps, delay: 130 + i * 5, durationInFrames: 30, reverse: true });
    const s = Math.max(0, enter * leave);
    card.scale({ x: s, y: s });
    card.rotation((1 - enter) * -60);
  });
});

comp.add(seq);
export default comp;
