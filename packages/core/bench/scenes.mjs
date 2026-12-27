/** What `layout.mjs` times. Each takes core and fills a sequence of `FRAMES` frames. */

export const FRAMES = 600;

const WORDS =
  "Layout runs on every frame of the timeline even when nothing on the slide has moved since the last one".split(
    " ",
  );
const words = (n, from = 0) =>
  Array.from({ length: n }, (_, i) => WORDS[(from + i) % WORDS.length]).join(" ");

/** A 1080x1920 slide: a title, then ten cards with a heading and a paragraph each. */
function slide(core, seq) {
  const { Block, Flex, Text, Rect } = core;
  const page = new Flex({
    width: 1080,
    height: 1920,
    flexDirection: "column",
    padding: 60,
    gap: 24,
  });
  const title = new Text({ text: words(9), fontSize: 64, fill: "#111" });
  page.add(title);
  const cards = [];
  for (let i = 0; i < 10; i++) {
    const card = new Block({
      flexDirection: "row",
      padding: 20,
      gap: 16,
      background: "#eee",
      cornerRadius: 12,
      alignItems: "center",
    });
    const body = new Flex({ flexDirection: "column", gap: 6, flexGrow: 1, flexShrink: 1 });
    body.add(new Text({ text: words(5, i), fontSize: 30, fill: "#111" }));
    body.add(new Text({ text: words(28, i), fontSize: 22, fill: "#444" }));
    card.add(new Rect({ width: 48, height: 48, fill: "#c33" }), body);
    page.add(card);
    cards.push(card);
  }
  seq.add(page);
  return { page, title, cards };
}

export const SCENES = {
  // Nothing changes at all.
  still: (core, seq) => void slide(core, seq),
  // The usual entrance: opacity, scale and the slide's own position.
  "paint-only": (core, seq) => {
    const { page, cards } = slide(core, seq);
    seq.register((f) => {
      page.x(f % 100);
      page.opacity(0.5 + (f % 50) / 100);
      for (const [i, card] of cards.entries()) {
        card.opacity(((f + i) % 60) / 60);
        card.scaleX(1 + ((f + i) % 10) / 100);
      }
    });
  },
  // One card's background changes color every frame.
  "card color": (core, seq) => {
    const { cards } = slide(core, seq);
    seq.register((f) => cards[0].setAttr("background", `rgb(${f % 255}, 0, 0)`));
  },
  // A title types itself above a still page.
  typewriter: (core, seq) => {
    const { page } = slide(core, seq);
    page.add(
      new core.Text({
        text: words(20),
        fontSize: 30,
        fill: "#111",
        typewriter: { durationInFrames: FRAMES },
      }),
    );
  },
  // Layout really changes every frame, so this is what the check costs.
  "gap animates": (core, seq) => {
    const { page } = slide(core, seq);
    seq.register((f) => page.setAttr("gap", 10 + (f % 40) / 4));
  },
  // Paragraphs straight in one column, the cheapest way to lay out text.
  "still, plain column": (core, seq) => {
    const page = new core.Flex({ width: 1080, flexDirection: "column", padding: 60, gap: 24 });
    for (let i = 0; i < 20; i++) page.add(new core.Text({ text: words(20, i), fontSize: 24 }));
    seq.add(page);
  },
  // No text: 200 shapes in a grid, where layout is cheap to begin with.
  "still shapes": (core, seq) => void grid(core, seq),
  // The worst case for the check: cheap layout that really changes every frame.
  "shapes, gap animates": (core, seq) => {
    const page = grid(core, seq);
    seq.register((f) => page.setAttr("gap", (f % 40) / 4));
  },
};

/** 20 rows of 10 squares. */
function grid(core, seq) {
  const { Flex, Rect } = core;
  const page = new Flex({ width: 1080, height: 1920, flexDirection: "column", gap: 4 });
  for (let r = 0; r < 20; r++) {
    const row = new Flex({ gap: 4 });
    for (let c = 0; c < 10; c++) row.add(new Rect({ width: 50, height: 50, fill: "red" }));
    page.add(row);
  }
  seq.add(page);
  return page;
}
