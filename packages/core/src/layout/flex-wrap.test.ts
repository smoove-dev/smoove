import Konva from "konva";
import { describe, expect, it } from "vitest";
import { Composition } from "../engine/composition.js";
import type { LoadedImage } from "../engine/runtime-defaults.js";
import { Sequence } from "../engine/sequence.js";
import { Block } from "./block.js";
import { Flex } from "./flex/flex.js";
import type { FlexConfig } from "./flex/types.js";
import { Image } from "./image.js";
import { Rect } from "./shapes.js";
import { Text } from "./text/text.js";

// The numbers are what Chrome gives for the same boxes, unless a test says otherwise.

const rect = (width: number, height: number, props: object = {}) =>
  new Rect({ width, height, ...props });
const text = (value: string, props: object = {}) =>
  new Text({ text: value, fontSize: 20, ...props });

type Child = Rect | Text | Flex | Image | Konva.Rect;
type Kind = new (config: FlexConfig) => Flex;

function make(Container: Kind, config: FlexConfig, children: Child[]): Flex {
  const node = new Container(config);
  for (const child of children) node.add(child);
  return node;
}
const flex = (config: FlexConfig, ...children: Child[]) => make(Flex, config, children);
const block = (config: ConstructorParameters<typeof Block>[0], ...children: Child[]) =>
  make(Block as unknown as Kind, config as FlexConfig, children);
const wrap = (config: FlexConfig, ...children: Child[]) =>
  flex({ flexWrap: "wrap", ...config }, ...children);

const box = (n: Konva.Node) => [n.x(), n.y(), n.width(), n.height()];
const at = (n: Konva.Node) => [n.x(), n.y()];
const boxes = (nodes: Konva.Node[]) => nodes.map(box);

/** Lay `root` out and return where its children are. */
function layout(root: Flex): number[][] {
  root.computeLayout();
  return boxes(root.getChildren());
}

describe("a row that wraps", () => {
  it("is as tall as all its lines", () => {
    const root = wrap({ width: 200 }, rect(120, 50), rect(120, 50));
    expect(layout(root)).toEqual([
      [0, 0, 120, 50],
      [0, 50, 120, 50],
    ]);
    expect(root.height()).toBe(100);
  });

  it("stays on one line without flexWrap, or when everything fits", () => {
    const kids = () => [rect(100, 50), rect(100, 50)];
    expect(layout(flex({ width: 150 }, ...kids()))[1]).toEqual([100, 0, 100, 50]);
    expect(layout(wrap({ width: 200 }, ...kids()))[1]).toEqual([100, 0, 100, 50]);
    expect(layout(wrap({ flexWrap: "nowrap", width: 150 }, ...kids()))[1]).toEqual([
      100, 0, 100, 50,
    ]);
  });

  it("counts the gap and the margins when it breaks", () => {
    const row = (width: number) =>
      layout(wrap({ width, gap: 10 }, rect(50, 20, { margin: [0, 5] }), rect(50, 20)));
    expect(row(120)[1]).toEqual([70, 0, 50, 20]);
    expect(row(119)[1]).toEqual([0, 30, 50, 20]);
  });

  it("takes padding and border off the room for the lines", () => {
    const kids = [rect(80, 20), rect(80, 20)];
    const card = block({ width: 180, flexWrap: "wrap", padding: 10, borderSize: 2 }, ...kids);
    card.computeLayout();
    expect(kids.map(at)).toEqual([
      [12, 12],
      [12, 32],
    ]);
    expect(card.height()).toBe(64);
  });

  it("never wraps without a width from anywhere", () => {
    const root = wrap({ gap: 5 }, rect(500, 20), rect(500, 20));
    layout(root);
    expect([root.width(), root.height()]).toEqual([1005, 20]);
  });

  it("gives an item wider than the row a line of its own", () => {
    expect(layout(wrap({ width: 100 }, rect(40, 10), rect(150, 10), rect(40, 10)))).toEqual([
      [0, 0, 40, 10],
      [0, 10, 150, 10],
      [0, 20, 40, 10],
    ]);
  });

  it("skips hidden children, and copes with having none", () => {
    const hidden = rect(80, 20, { visible: false });
    const root = wrap({ width: 100, gap: 4 }, rect(80, 20), hidden, rect(80, 20));
    layout(root);
    expect(root.height()).toBe(44);
    const empty = wrap({ width: 100, padding: 5 });
    layout(empty);
    expect([empty.width(), empty.height()]).toEqual([100, 10]);
  });
});

describe("gaps", () => {
  const four = () => [rect(40, 20), rect(40, 20), rect(40, 20), rect(40, 20)];

  it("uses rowGap between lines and columnGap between items, gap for whichever is missing", () => {
    const second = (config: FlexConfig) => {
      const [, b, c] = layout(wrap({ width: 100, ...config }, ...four())) as number[][];
      return [b?.[0], c?.[1]];
    };
    expect(second({ gap: 8 })).toEqual([48, 28]);
    expect(second({ gap: 8, rowGap: 3 })).toEqual([48, 23]);
    expect(second({ gap: 8, columnGap: 3 })).toEqual([43, 28]);
    expect(second({ rowGap: 3 })).toEqual([40, 23]);
    expect(second({ gap: 8, rowGap: 0, columnGap: 0 })).toEqual([40, 20]);
  });

  it("keeps their meaning in a column, where columnGap is between the lines", () => {
    const root = wrap(
      { flexDirection: "column", height: 50, rowGap: 5, columnGap: 20, alignItems: "flex-start" },
      ...four(),
    );
    expect(layout(root).map(([x, y]) => [x, y])).toEqual([
      [0, 0],
      [0, 25],
      [60, 0],
      [60, 25],
    ]);
    expect(root.width()).toBe(100);
  });

  it("works without wrapping too", () => {
    const row = flex({ gap: 9, columnGap: 4, rowGap: 30 }, rect(10, 10), rect(10, 10));
    expect(layout(row)[1]).toEqual([14, 0, 10, 10]);
    const column = flex(
      { flexDirection: "column", columnGap: 4, rowGap: 30 },
      rect(10, 10),
      rect(10, 10),
    );
    expect(layout(column)[1]).toEqual([0, 40, 10, 10]);
  });
});

describe("lining up", () => {
  it("shares out the free space of each line by itself", () => {
    const root = (justifyContent: FlexConfig["justifyContent"]) =>
      layout(wrap({ width: 100, justifyContent }, rect(30, 10), rect(30, 10), rect(80, 10))).map(
        ([x]) => x,
      );
    expect(root("center")).toEqual([20, 50, 10]);
    expect(root("flex-end")).toEqual([40, 70, 20]);
    expect(root("space-between")).toEqual([0, 70, 0]);
  });

  it("lines items up within their own line", () => {
    const root = wrap(
      { width: 100, alignItems: "center" },
      rect(50, 10),
      rect(50, 30),
      rect(50, 20, { alignSelf: "flex-end" }),
      rect(50, 60),
    );
    expect(layout(root).map(([, y]) => y)).toEqual([10, 0, 70, 30]);
  });

  it("stretches an item without a height to its line, not to the container", () => {
    const loose = new Rect({ width: 50 });
    layout(wrap({ width: 100 }, loose, rect(50, 30), rect(50, 60)));
    expect(box(loose)).toEqual([0, 0, 50, 30]);
  });

  it("gives the lines equal shares of a taller container", () => {
    const root = wrap({ width: 100, height: 200, gap: 20 }, rect(80, 30), rect(80, 50));
    // 100 left over: each line gets 50 more.
    expect(layout(root).map(([, y]) => y)).toEqual([0, 100]);
  });

  it("lets lines that don't fit stick out of a fixed height", () => {
    const root = wrap({ width: 100, height: 40 }, rect(80, 30), rect(80, 30));
    expect(layout(root).map(([, y]) => y)).toEqual([0, 30]);
    expect(root.height()).toBe(40);
  });

  it("stacks the lines from the other side with wrap-reverse", () => {
    const root = wrap({ width: 100, flexWrap: "wrap-reverse" }, rect(80, 30), rect(80, 50));
    expect(layout(root).map(([, y]) => y)).toEqual([50, 0]);
  });
});

describe("sizes in a line", () => {
  it("grows and shrinks each line by itself", () => {
    const root = wrap(
      { width: 100 },
      rect(30, 10, { flexGrow: 1 }),
      rect(30, 10, { flexGrow: 3 }),
      rect(60, 10, { flexGrow: 1 }),
      rect(150, 10, { flexShrink: 1 }),
    );
    expect(layout(root)).toEqual([
      [0, 0, 40, 10],
      [40, 0, 60, 10],
      [0, 10, 100, 10],
      [0, 20, 100, 10],
    ]);
  });

  it("breaks by flexBasis when there is one", () => {
    const kids = () => [1, 2, 3].map(() => new Rect({ height: 10, flexBasis: 60, flexGrow: 1 }));
    expect(layout(wrap({ width: 130 }, ...kids()))).toEqual([
      [0, 0, 65, 10],
      [65, 0, 65, 10],
      [0, 10, 130, 10],
    ]);
  });

  it("takes percentages of the container, not of the line", () => {
    const root = wrap(
      { width: 200, height: 100, alignItems: "flex-start" },
      rect(0, 0, { width: "50%", height: "25%" }),
      rect(0, 0, { width: "50%", height: "50%" }),
      rect(0, 0, { width: "50%", height: "50%" }),
    );
    expect(layout(root).map(([, , w, h]) => [w, h])).toEqual([
      [100, 25],
      [100, 50],
      [100, 50],
    ]);
  });
});

it("hugs a reversed column whose percentage height counts for nothing", () => {
  const column = flex({ flexDirection: "column-reverse", height: "30%" }, rect(20, 10));
  const root = wrap({ width: 100 }, column);
  layout(root);
  expect([box(column), root.height()]).toEqual([[0, 0, 20, 10], 10]);
});

describe("a column that wraps", () => {
  it("starts a new column, and is as wide as all of them", () => {
    const root = wrap(
      { flexDirection: "column", height: 100, gap: 10, alignItems: "flex-start" },
      rect(30, 50),
      rect(50, 40),
      rect(20, 40),
    );
    expect(layout(root)).toEqual([
      [0, 0, 30, 50],
      [0, 60, 50, 40],
      [60, 0, 20, 40],
    ]);
    expect([root.width(), root.height()]).toEqual([80, 100]);
  });

  it("never wraps without a height from anywhere", () => {
    const root = wrap({ flexDirection: "column", width: 60 }, rect(20, 400), rect(20, 400));
    layout(root);
    expect(root.height()).toBe(800);
  });
});

describe("right to left", () => {
  it("starts at the right, with the gaps where they were", () => {
    const config = { width: 100, gap: 2, rowGap: 7, columnGap: 20, padding: [0, 3, 0, 5] } as const;
    const kids = () => [rect(40, 10), rect(30, 10), rect(50, 10)];
    const ltr = layout(wrap({ ...config }, ...kids()));
    const rtl = layout(wrap({ ...config, padding: [0, 5, 0, 3], direction: "rtl" }, ...kids()));
    expect(ltr.map(([x, y]) => [x, y])).toEqual([
      [5, 0],
      [65, 0],
      [5, 17],
    ]);
    expect(rtl).toEqual(ltr.map(([x = 0, y = 0, w = 0, h = 0]) => [100 - x - w, y, w, h]));
  });

  it("puts the first column at the right", () => {
    const root = wrap(
      { flexDirection: "column", height: 30, width: 100, direction: "rtl" },
      rect(20, 30, { alignSelf: "flex-start" }),
      rect(20, 30, { alignSelf: "flex-start" }),
    );
    expect(layout(root).map(([x]) => x)).toEqual([80, 30]);
  });

  it("goes the other way round in a row-reverse", () => {
    const root = wrap({ flexDirection: "row-reverse", width: 100 }, rect(60, 10), rect(60, 10));
    expect(layout(root).map(([x, y]) => [x, y])).toEqual([
      [40, 0],
      [40, 10],
    ]);
  });
});

describe("a wrapping container inside another", () => {
  const tags = (config: FlexConfig = {}) =>
    wrap({ gap: 10, ...config }, rect(80, 20), rect(80, 20), rect(80, 20));

  it("pushes down what comes after it in a column", () => {
    const list = tags();
    const after = rect(50, 10);
    const root = flex({ flexDirection: "column", width: 200, gap: 5 }, list, after);
    expect(layout(root)).toEqual([
      [0, 0, 200, 50],
      [0, 55, 50, 10],
    ]);
  });

  it("wraps at the room a row leaves it", () => {
    const list = tags({ flexGrow: 1, flexBasis: 0 });
    const root = flex({ width: 250 }, rect(50, 10), list);
    layout(root);
    expect(box(list)).toEqual([50, 0, 200, 50]);
  });

  it("is cut back to the container instead of sticking out, unless it may not shrink", () => {
    const list = tags();
    const root = flex({ width: 200, alignItems: "flex-start" }, list);
    layout(root);
    expect(box(list)).toEqual([0, 0, 200, 50]);
    const stiff = tags({ flexShrink: 0 });
    layout(flex({ width: 200, alignItems: "flex-start" }, stiff));
    expect(stiff.width()).toBe(260);
  });

  it("shares missing room with a sibling that shrinks", () => {
    const inner = wrap({ gap: 10 }, ...Array.from({ length: 5 }, () => rect(70, 20)));
    const root = flex({ width: 300, gap: 10 }, rect(80, 80, { flexShrink: 1 }), inner);
    const [title, tags] = layout(root);
    // 80 and 390 give up 180 in proportion.
    expect(title).toEqual([0, 0, 49, 80]);
    expect(tags).toEqual([59, 0, 241, 50]);
  });

  it("hugs its lines through a card that hugs it", () => {
    const list = tags({ width: 180 });
    const card = block({ padding: 10, flexDirection: "column" }, list);
    card.computeLayout();
    expect([card.width(), card.height()]).toEqual([200, 70]);
  });

  it("works inside a wrapping container", () => {
    const list = wrap({ width: 100 }, rect(60, 20), rect(60, 20));
    const root = wrap({ width: 150, gap: 10 }, list, rect(60, 10));
    expect(layout(root)).toEqual([
      [0, 0, 100, 40],
      [0, 50, 60, 10],
    ]);
    expect(root.height()).toBe(60);
  });
});

describe("text in a wrapping row", () => {
  const LONG = "Some longer words that need to wrap over a few lines of text";
  /** A text's box, laid out in a container that leaves it alone. */
  const natural = (value: string) => {
    const t = text(value);
    layout(flex({}, t));
    return t.width();
  };

  it("counts each text at its full width", () => {
    const words = ["alpha", "beta", "gamma"];
    const [a = 0, b = 0, c = 0] = words.map(natural);
    const row = (width: number) =>
      layout(wrap({ width, gap: 10 }, ...words.map((w) => text(w)))).map(([, y]) => y);
    expect(row(a + b + c + 20)).toEqual([0, 0, 0]);
    expect(row(a + b + c + 19)).toEqual([0, 0, 30]);
  });

  it("wraps a text wider than the row, and moves the next line down by all of it", () => {
    const long = text(LONG);
    const root = wrap({ width: 300, gap: 10 }, text("one"), long, text("two"));
    const [, second, third] = layout(root) as number[][];
    expect(second?.[1]).toBe(30);
    expect(second?.[2]).toBeLessThanOrEqual(300);
    expect(second?.[3]).toBe(40);
    expect(third?.[1]).toBe(80);
    expect(root.height()).toBe(100);
  });

  it("keeps a chip as wide as its label, at any depth", () => {
    const labels = ["alpha", "beta", "gamma ray"];
    const chip = (label: string) => block({ padding: [4, 10] }, text(label));
    const chips = labels.map(chip);
    layout(wrap({ width: 260, gap: 8 }, ...chips));
    expect(chips.map((c) => [c.width(), c.height()])).toEqual(
      labels.map((label) => [natural(label) + 20, 28]),
    );
    const nested = labels.map(chip);
    layout(wrap({ width: 600 }, flex({}, ...nested)));
    expect(nested.map((c) => c.width())).toEqual(chips.map((c) => c.width()));
  });

  it("hugs a card's widest child, text or not", () => {
    const title = text("A title");
    const card = block({ padding: 5, flexDirection: "column" }, title, rect(20, 20));
    layout(wrap({ width: 400 }, card));
    expect(card.width()).toBe(natural("A title") + 10);
    expect(title.height()).toBe(20);
  });
});

// flexily takes the margins of such a container off twice once it has a height,
// and a line always has one.
describe("text in a wrapping column", () => {
  const long = (props: object = {}) =>
    text("Some longer words that wrap over lines", { lineHeight: 1, ...props });
  const short = (props: object = {}) => text("x", { lineHeight: 1, ...props });
  const column = (config: FlexConfig, ...children: Child[]) =>
    wrap({ flexDirection: "column", ...config }, ...children);

  it("moves what comes after it down by all of its lines", () => {
    const root = column({ width: 300 }, long(), short());
    expect(layout(root)).toEqual([
      [0, 0, 300, 40],
      [0, 40, 300, 20],
    ]);
    expect(root.height()).toBe(60);
  });

  it("wraps at the width of the column, not at its height", () => {
    const root = column({ width: 420, height: 200 }, long(), short());
    expect(layout(root)).toEqual([
      [0, 0, 420, 20],
      [0, 20, 420, 20],
    ]);
  });

  it("only starts a new column when the text really doesn't fit", () => {
    const three = (height: number) =>
      layout(
        column(
          { width: 900, height, gap: 10 },
          ...["one two three", "four five six", "seven eight nine"].map((t) =>
            text(t, { lineHeight: 1 }),
          ),
        ),
      );
    expect(three(80).map(([, y]) => y)).toEqual([0, 30, 60]);
    expect(three(79).map(([, y]) => y)).toEqual([0, 30, 0]);
  });

  it("wraps inside a card that is held to the width of the column", () => {
    for (const height of [undefined, 200]) {
      const words = long();
      const card = block({ flexDirection: "column", padding: 5 }, words);
      const root = column({ width: 300, height }, card, short());
      expect(layout(root)).toEqual([
        [0, 0, 300, 50],
        [0, 50, 300, 20],
      ]);
      expect(box(words)).toEqual([5, 5, 290, 40]);
    }
  });

  it("makes a card in a row as tall as its text turns out", () => {
    const words = long();
    const root = column({ width: 300, height: 200 }, block({ padding: 5 }, words), short());
    expect(layout(root)).toEqual([
      [0, 0, 300, 50],
      [0, 50, 300, 20],
    ]);
    expect(words.height()).toBe(40);
  });

  it("stays inside a reversed column that hugs it", () => {
    const words = text("beta gamma", { lineHeight: 1 });
    const inner = column({ flexDirection: "column-reverse" }, words);
    flex({ flexDirection: "column", width: 420, height: 80 }, inner).computeLayout();
    expect(box(inner)).toEqual([0, 0, 420, 20]);
    expect(box(words)).toEqual([0, 0, 420, 20]);
  });

  it("keeps one column in a row, where the height comes from the text", () => {
    const inner = column({ width: 200 }, long(), short());
    const root = flex({ width: 420 }, inner, rect(50, 50));
    expect(layout(root)[0]).toEqual([0, 0, 200, 60]);
    expect(boxes(inner.getChildren())).toEqual([
      [0, 0, 200, 40],
      [0, 40, 200, 20],
    ]);
  });

  it("does the same for a plain Konva.Text", () => {
    const raw = new Konva.Text({ text: "Some longer words that wrap over lines", fontSize: 20 });
    const root = column({ width: 420, height: 200 }, raw, short());
    root.computeLayout();
    expect(root.getChildren().map((n) => n.y())).toEqual([0, 20]);
  });
});

it("lines items up inside a container with a margin inside an item", () => {
  const icon = rect(20, 30);
  layout(wrap({ width: 200 }, flex({}, flex({ margin: 10, alignItems: "flex-end" }, icon))));
  expect(at(icon)).toEqual([0, 0]);
});

it("wraps images at the size of their bitmap", () => {
  const picture = () => {
    const src = Konva.Util.createCanvasElement();
    src.width = 60;
    src.height = 30;
    Object.assign(src, { naturalWidth: 60, naturalHeight: 30 });
    return new Image({ src: src as unknown as LoadedImage });
  };
  expect(layout(wrap({ width: 130 }, picture(), picture(), picture()))).toEqual([
    [0, 0, 60, 30],
    [60, 0, 60, 30],
    [0, 30, 60, 30],
  ]);
});

describe("changes over time", () => {
  function mount(root: Flex, update?: (frame: number) => void): Composition {
    const comp = new Composition({
      id: "wrap",
      width: 400,
      height: 300,
      fps: 30,
      durationInFrames: 60,
    });
    const seq = new Sequence();
    seq.add(root);
    if (update) seq.register(update);
    comp.add(seq);
    comp.setFrame(1);
    return comp;
  }

  it("follows an animated width and gap", () => {
    const root = wrap({ width: 100 }, rect(40, 10), rect(40, 10), rect(40, 10));
    const comp = mount(root, (f) => {
      root.width(f < 10 ? 100 : 130);
      root.setAttr("rowGap", f);
    });
    comp.setFrame(5);
    expect(root.height()).toBe(25);
    comp.setFrame(12);
    expect(root.height()).toBe(10);
    comp.setFrame(3);
    expect(root.height()).toBe(23);
  });

  it("follows flexWrap set on or off, and a gap taken off again", () => {
    const root = flex({ width: 100, gap: 5 }, rect(60, 10), rect(60, 10));
    const comp = mount(root);
    expect(root.height()).toBe(10);
    root.setAttr("flexWrap", "wrap");
    comp.setFrame(2);
    expect(root.height()).toBe(25);
    root.setAttr("rowGap", 20);
    comp.setFrame(3);
    expect(root.height()).toBe(40);
    root.setAttr("rowGap", undefined);
    comp.setFrame(4);
    expect(root.height()).toBe(25);
    root.setAttr("flexWrap", undefined);
    comp.setFrame(5);
    expect(root.height()).toBe(10);
  });
});
