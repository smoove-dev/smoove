import Konva from "konva";
import { describe, expect, it, vi } from "vitest";
import {
  Block,
  Circle,
  Clip,
  Composition,
  Flex,
  type FlexilyNode,
  Font,
  Group,
  Image,
  type KMLayoutNode,
  type LayoutBox,
  Line,
  Rect,
  Sequence,
  setDefaultFontLoader,
  Text,
} from "../index.js";
import { dump } from "../test/random-scene.js";
import { forgetLayout, layoutVersion } from "./flex/record.js";

const LONG = "A sentence that is long enough to wrap over a few lines in a narrow box";

function mount(...nodes: (Konva.Group | Konva.Shape)[]) {
  const comp = new Composition({
    id: "skip",
    width: 800,
    height: 600,
    fps: 30,
    durationInFrames: 100,
  });
  const seq = new Sequence();
  seq.add(...nodes);
  comp.add(seq);
  // Shapes measure what layout last wrote to them, so let that settle.
  comp.setFrame(1);
  comp.setFrame(2);
  return { comp, seq };
}

/** Make a change, run a frame, and say whether layout ran for it. */
function reruns(comp: Composition, root: Konva.Node, change: () => void): boolean {
  const before = layoutVersion(root);
  change();
  comp.setFrame(comp.frame.get() + 1);
  return layoutVersion(root) !== before;
}

/** An image the canvas can draw, with the size an `<img>` would report. */
function picture(width: number, height: number): HTMLImageElement {
  const el = Konva.Util.createCanvasElement();
  el.width = 1;
  el.height = 1;
  return Object.assign(el, { naturalWidth: width, naturalHeight: height }) as never;
}

const box = (n: Konva.Node) => [n.x(), n.y(), n.width(), n.height()];

describe("a frame where no layout input changed", () => {
  it("does not run layout or measure text", () => {
    const text = new Text({ text: LONG, fontSize: 20 });
    const root = new Flex({ width: 300, flexDirection: "column" });
    root.add(text, new Rect({ width: 10, height: 10 }));
    const { comp } = mount(root);
    const measured = vi.spyOn(Konva.Text.prototype, "measureSize");
    expect(reruns(comp, root, () => {})).toBe(false);
    expect(measured).not.toHaveBeenCalled();
    measured.mockRestore();
  });

  it("does not run layout for opacity, scale, rotation, fill or the root's position", () => {
    const text = new Text({ text: LONG, fontSize: 20 });
    const rect = new Rect({ width: 10, height: 10, fill: "red" });
    const root = new Flex({ width: 300 });
    root.add(text, rect);
    const { comp } = mount(root);
    const paint = () => {
      root.position({ x: 5, y: 6 });
      root.opacity(0.5);
      text.scale({ x: 2, y: 2 });
      text.setFill("blue");
      rect.rotation(20);
      rect.fill("green");
    };
    // `setFill` lays the glyphs out itself, which is not a layout of the root.
    expect(reruns(comp, root, paint)).toBe(false);
  });

  it("does not run layout for a change in another root, or for new nodes elsewhere", () => {
    const root = new Flex({});
    root.add(new Rect({ width: 10, height: 10 }));
    const other = new Flex({});
    other.add(new Rect({ width: 10, height: 10 }));
    const { comp, seq } = mount(root, other);
    const change = () => {
      other.setAttr("gap", 5);
      other.add(new Rect({ width: 10, height: 10 }));
      seq.add(new Rect({ width: 10, height: 10 }));
    };
    expect(reruns(comp, root, change)).toBe(false);
  });

  it("does not run layout while a typewriter with a reserved height types", () => {
    const text = new Text({ text: LONG, fontSize: 20, typewriter: { fade: true, cursor: true } });
    const root = new Flex({ width: 300, flexDirection: "column" });
    root.add(text);
    const { comp } = mount(root);
    expect(reruns(comp, root, () => {})).toBe(false);
  });

  it("puts back a child that something else moved or resized", () => {
    const text = new Text({ text: "one", fontSize: 20 });
    const rect = new Rect({ width: 10, height: 10 });
    const circle = new Circle({ width: 20, height: 20 });
    const raw = new Konva.Rect({ width: 30, height: 30 });
    const card = new Block({ width: 40, height: 40 });
    const root = new Flex({ gap: 7 });
    const all = [text, rect, circle, raw, card];
    root.add(...all);
    const { comp } = mount(root);
    const before = all.map(box);
    for (const n of all) n.position({ x: 400, y: 400 });
    card.setAttr("__kmWidth", 40);
    comp.setFrame(50);
    expect(all.map(box)).toEqual(before);
  });

  it("still restyles a Block whose background or shadow changed", () => {
    const shadow = { color: "black", blur: 2 };
    const card = new Block({ width: 40, height: 40, background: "red", shadow });
    const root = new Flex({});
    root.add(card);
    const { comp } = mount(root);
    const bg = card.getChildren()[0] as Konva.Rect;
    const change = () => {
      card.setAttr("background", "blue");
      shadow.blur = 9;
      card.setAttr("cornerRadius", 4);
    };
    expect(reruns(comp, root, change)).toBe(false);
    expect([bg.fill(), bg.shadowBlur(), bg.cornerRadius()]).toEqual(["blue", 9, 4]);
  });

  it("still refits an Image whose objectFit changed", () => {
    const image = new Image({ src: picture(100, 50), width: 40, height: 40 });
    const root = new Flex({});
    root.add(image);
    const { comp } = mount(root);
    expect(reruns(comp, root, () => image.setAttr("objectFit", "contain"))).toBe(false);
    expect((image.getChildren()[0] as Konva.Image).height()).toBe(20);
  });
});

describe("a change that moves the layout", () => {
  const scene = () => {
    const text = new Text({ text: LONG, fontSize: 20 });
    const rect = new Rect({ width: 30, height: 30 });
    const inner = new Block({ width: "50%", padding: [1, 2], flexDirection: "column" });
    inner.add(text);
    const root = new Flex({ width: 400, padding: [4, 5, 6, 7], gap: 3 });
    root.add(inner, rect);
    return { root, inner, text, rect, ...mount(root) };
  };
  type Scene = ReturnType<typeof scene>;

  const cases: Record<string, (s: Scene) => void> = {
    "text content": (s) => s.text.setText("short"),
    "font size": (s) => s.text.setFontSize(31),
    "maxLines set as an attribute": (s) => s.text.setAttr("maxLines", 1),
    "a size": (s) => s.rect.width(55),
    "a percentage": (s) => s.inner.width("70%"),
    "the parent a percentage is a share of": (s) => s.root.width(300),
    "a size back to auto": (s) => s.inner.width("auto"),
    gap: (s) => s.root.setAttr("gap", 11),
    columnGap: (s) => s.root.setAttr("columnGap", 11),
    rowGap: (s) => {
      s.root.setAttrs({ flexDirection: "column", rowGap: 11 });
    },
    flexWrap: (s) => {
      s.rect.width(250);
      s.root.setAttr("flexWrap", "wrap");
    },
    padding: (s) => s.inner.setAttr("padding", 9),
    "padding edited in place": (s) => {
      s.root.attrs.padding[3] = 70;
    },
    margin: (s) => s.rect.setAttr("margin", { left: 9 }),
    border: (s) => s.inner.setAttr("borderSize", 6),
    alignItems: (s) => s.root.setAttr("alignItems", "center"),
    alignSelf: (s) => s.rect.setAttr("alignSelf", "flex-end"),
    justifyContent: (s) => s.root.setAttr("justifyContent", "space-between"),
    flexGrow: (s) => s.rect.setAttr("flexGrow", 1),
    flexDirection: (s) => s.root.setAttr("flexDirection", "column"),
    direction: (s) => s.root.setAttr("direction", "rtl"),
    visible: (s) => s.inner.visible(false),
    "adding a child": (s) => s.root.add(new Rect({ width: 5, height: 5 })),
    "removing a child": (s) => s.inner.remove(),
    "destroying a nested child": (s) => s.text.destroy(),
    "moving a child to the front": (s) => s.inner.moveToTop(),
    "setting a child's z-index": (s) => s.rect.zIndex(0),
    "moving a child to another container": (s) => s.inner.add(s.rect),
  };

  for (const [name, change] of Object.entries(cases)) {
    it(`lays out again for ${name}, as a fresh layout would`, () => {
      const s = scene();
      expect(reruns(s.comp, s.root, () => change(s))).toBe(true);
      const got = [s.root, s.inner, s.text, s.rect].map(box);
      const lines = s.text.measure().lines?.map((l) => l.range);

      const fresh = scene();
      change(fresh);
      fresh.comp.setFrame(1);
      fresh.comp.setFrame(2);
      expect(got).toEqual([fresh.root, fresh.inner, fresh.text, fresh.rect].map(box));
      expect(lines).toEqual(fresh.text.measure().lines?.map((l) => l.range));
    });
  }

  it("sees a direction set on a container above a plain group", () => {
    const root = new Flex({ width: 200 });
    root.add(new Rect({ width: 10, height: 10 }));
    const group = new Group();
    group.add(root);
    const outer = new Flex({ width: 400 });
    outer.add(group);
    const { comp } = mount(outer);
    expect(reruns(comp, root, () => outer.setAttr("direction", "rtl"))).toBe(true);
    expect(root.getChildren()[0]?.x()).toBe(190);
  });

  it("sees the stage change size under a percentage", () => {
    const root = new Flex({ width: "50%" });
    root.add(new Rect({ width: "100%", height: 10 }));
    const { comp } = mount(root);
    expect(reruns(comp, root, () => comp.width(400))).toBe(true);
    expect(root.width()).toBe(200);
  });

  it("sees an image get its size, wrapped or raw", async () => {
    let done: (img: HTMLImageElement) => void = () => {};
    const loader = () => new Promise<HTMLImageElement>((r) => (done = r));
    const image = new Image({ src: "a.png", loader: loader as never });
    const el = picture(0, 0);
    const raw = new Konva.Image({ image: el });
    const root = new Flex({});
    root.add(image, raw);
    const { comp } = mount(root);
    done(picture(90, 45));
    await Promise.resolve();
    await Promise.resolve();
    expect(reruns(comp, root, () => {})).toBe(true);
    expect(image.width()).toBe(90);
    // No attribute is written when an <img> finishes loading.
    Object.assign(el, { naturalWidth: 20, naturalHeight: 10 });
    expect(reruns(comp, root, () => {})).toBe(true);
    expect(root.width()).toBe(110);
  });

  it("sees a raw Konva child change", () => {
    const text = new Konva.Text({ text: "one", fontSize: 20 });
    const rect = new Konva.Rect({ width: 10, height: 10 });
    const root = new Flex({});
    root.add(text, rect);
    const { comp } = mount(root);
    const narrow = rect.x();
    expect(reruns(comp, root, () => text.text("one two three"))).toBe(true);
    expect(rect.x()).toBeGreaterThan(narrow);
    expect(reruns(comp, root, () => text.fill("red"))).toBe(false);
    expect(reruns(comp, root, () => rect.width(44))).toBe(true);
    expect(root.width()).toBe(rect.x() + 44);
  });

  it("sees a shape's own geometry change", () => {
    const circle = new Circle({ radius: 10 });
    const root = new Flex({});
    root.add(circle);
    const { comp } = mount(root);
    expect(reruns(comp, root, () => circle.radius(25))).toBe(true);
    expect(root.width()).toBe(50);
  });

  it("sees a font finish loading, for raw text too", async () => {
    setDefaultFontLoader(() => Promise.resolve());
    const root = new Flex({});
    root.add(new Konva.Text({ text: "one", fontFamily: "Late" }));
    const { comp } = mount(root);
    const font = new Font({ family: "Late", faces: [{ src: "late.woff2" }] });
    await font.load();
    expect(reruns(comp, root, () => {})).toBe(true);
    expect(reruns(comp, root, () => {})).toBe(false);
  });

  it("sees a face load in a Font whose other face fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let finish = (): void => {};
    class Own extends Font {
      protected override loadFace(face: { src: string }): Promise<void> {
        if (face.src === "bad") return Promise.reject(new Error("no such file"));
        return new Promise((resolve) => {
          finish = resolve;
        });
      }
    }
    const root = new Flex({});
    root.add(new Konva.Text({ text: "one", fontFamily: "Half" }));
    const { comp } = mount(root);
    await new Own({
      family: "Half",
      faces: [{ src: "bad" }, { src: "good", weight: 700 }],
    }).load();
    comp.setFrame(5);
    finish();
    await new Promise((resolve) => setTimeout(resolve));
    expect(reruns(comp, root, () => {})).toBe(true);
    vi.restoreAllMocks();
  });

  it("takes a Font whose loadFace returns nothing as loaded", async () => {
    // Plain JavaScript can do this, when the page loads the font itself.
    class Preloaded extends Font {
      protected override loadFace(): Promise<void> {
        return undefined as never;
      }
    }
    const font = new Preloaded({ family: "Page", faces: [{ src: "page.woff2" }] });
    await font.load();
    expect(font.isLoaded).toBe(true);
  });

  it("takes a Font as loaded when the default loader returns nothing", async () => {
    setDefaultFontLoader(() => {});
    try {
      const root = new Flex({});
      root.add(new Konva.Text({ text: "one", fontFamily: "Quiet" }));
      const { comp } = mount(root);
      const font = new Font({ family: "Quiet", faces: [{ src: "quiet.woff2" }] });
      await font.load();
      expect(font.isLoaded).toBe(true);
      expect(reruns(comp, root, () => {})).toBe(true);
    } finally {
      setDefaultFontLoader(() => Promise.resolve());
    }
  });

  it("looks through the page's fonts once for all the roots of a sequence", () => {
    const faces = new Set([{ status: "loaded" }]);
    const walk = vi.spyOn(faces, "forEach");
    const root = () => new Flex({}).add(new Rect({ width: 10, height: 10 }));
    const roots = [root(), root(), root()];
    const { comp, seq } = mount(...roots);
    vi.stubGlobal("document", { fonts: faces });
    try {
      comp.setFrame(3);
      walk.mockClear();
      comp.setFrame(4);
      expect(walk).toHaveBeenCalledTimes(1);

      // A face an updater adds counts on the same frame, for every root.
      const before = roots.map(layoutVersion);
      seq.register((frame) => {
        if (frame === 5) faces.add({ status: "loaded" });
      });
      comp.setFrame(5);
      expect(roots.map(layoutVersion)).toEqual(before.map((v) => v + 1));

      // So does one added between frames, for a layout asked for directly.
      faces.add({ status: "loaded" });
      roots[2]?.computeLayout();
      expect(layoutVersion(roots[2] as Flex)).toBe((before[2] as number) + 2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows the whole text once its typewriter is removed", () => {
    for (const gone of [undefined, null, false]) {
      const text = new Text({ text: LONG, fontSize: 20, typewriter: { step: 0.5, cursor: true } });
      const root = new Flex({ width: 300 });
      root.add(text);
      const { comp } = mount(root);
      const clipped = () =>
        text.getChildren().some((c) => c instanceof Konva.Group && c.clipFunc() !== undefined);
      expect(clipped()).toBe(true);
      text.setAttr("typewriter", gone);
      comp.setFrame(10);
      expect(clipped()).toBe(false);
    }
  });

  it("types from the start again in a clip that left and came back", () => {
    const text = new Text({ text: LONG, fontSize: 20, typewriter: { step: 1 } });
    const root = new Flex({ width: 300 });
    root.add(text);
    const clip = new Clip({ from: 5, durationInFrames: 10 });
    clip.add(root);
    const { comp } = mount(clip);
    const shown = (frame: number) => {
      comp.setFrame(frame);
      return dump(text);
    };
    const [first, later] = [shown(5), shown(12)];
    expect(first).not.toBe(later);
    comp.setFrame(20);
    text.width();
    expect(shown(5)).toBe(first);
    comp.setFrame(20);
    expect(shown(12)).toBe(later);
  });

  it("lays out again after an error while reading what it depends on", () => {
    let broken = false;
    class Fragile extends Circle {
      override getSelfRect() {
        if (broken) throw new Error("once");
        return super.getSelfRect();
      }
    }
    const root = new Flex({ gap: 0 });
    const last = new Fragile({ radius: 5 });
    root.add(new Rect({ width: 20, height: 20 }), last);
    const { comp } = mount(root);
    const before = last.x();
    root.setAttr("gap", 50);
    broken = true;
    expect(() => comp.setFrame(5)).toThrow("once");
    broken = false;
    comp.setFrame(6);
    expect(last.x()).toBe(before + 50);
  });

  it("sees a typewriter without a reserved height reveal another line", () => {
    const text = new Text({
      text: LONG,
      fontSize: 20,
      typewriter: { reserveHeight: false, step: 2 },
    });
    const below = new Rect({ width: 10, height: 10 });
    const root = new Flex({ width: 200, flexDirection: "column" });
    root.add(text, below);
    const { comp } = mount(root);
    const first = below.y();
    comp.setFrame(60);
    expect(below.y()).toBeGreaterThan(first);
    comp.setFrame(2);
    expect(below.y()).toBe(first);
  });
});

describe("each value layout reads", () => {
  /** Change one thing: layout has to notice, and get what laying out from scratch gets. */
  function check(leaf: Konva.Group | Konva.Shape, change: () => void) {
    const root = new Flex({ width: 160, height: 90 });
    root.add(leaf, new Rect({ width: 40, height: 10 }));
    const { comp, seq } = mount(root);
    expect(reruns(comp, root, change)).toBe(true);
    comp.setFrame(comp.frame.get() + 1);
    const got = dump(seq);
    forgetLayout(root);
    comp.setFrame(comp.frame.get() + 1);
    expect(got).toBe(dump(seq));
  }

  const inner = (t: Text) => t.findOne("Text") as Konva.Text;
  const text = (extra: object = {}) => new Text({ text: LONG, fontSize: 20, ...extra });

  const onText: Record<string, [Text, (t: Text) => void]> = {
    text: [text(), (t) => t.setText("other")],
    fontSize: [text(), (t) => inner(t).fontSize(9)],
    fontFamily: [text(), (t) => inner(t).fontFamily("monospace")],
    fontStyle: [text(), (t) => inner(t).fontStyle("bold")],
    fontVariant: [text(), (t) => inner(t).fontVariant("small-caps")],
    lineHeight: [text(), (t) => inner(t).lineHeight(2)],
    letterSpacing: [text(), (t) => inner(t).letterSpacing(3)],
    padding: [text(), (t) => inner(t).padding(6)],
    "wrap on the glyphs": [text(), (t) => inner(t).wrap("char")],
    "align on the glyphs": [text(), (t) => inner(t).align("right")],
    wrap: [text(), (t) => t.setAttr("wrap", "none")],
    align: [text(), (t) => t.setAttr("align", "center")],
    direction: [text(), (t) => t.setAttr("direction", "rtl")],
    maxWidth: [text(), (t) => t.setAttr("maxWidth", 90)],
    maxHeight: [text(), (t) => t.setAttr("maxHeight", 50)],
    maxLines: [text(), (t) => t.setAttr("maxLines", 2)],
    trimBy: [text({ maxLines: 1 }), (t) => t.setAttr("trimBy", "letter")],
    ellipsis: [text({ maxLines: 1 }), (t) => t.setAttr("ellipsis", false)],
    "fitText min": [
      text({ fitText: { min: 30, max: 40 }, maxLines: 1 }),
      (t) => {
        t.attrs.fitText.min = 25;
      },
    ],
    "fitText max": [
      text({ fitText: { min: 5, max: 9 } }),
      (t) => {
        t.attrs.fitText.max = 12;
      },
    ],
    "fitText step": [
      text({ fitText: { min: 5, max: 40 }, maxLines: 2 }),
      (t) => {
        t.attrs.fitText.step = 20;
      },
    ],
    flexShrink: [text(), (t) => t.setAttr("flexShrink", 0)],
    flexBasis: [text(), (t) => t.setAttr("flexBasis", 25)],
  };
  for (const [name, [node, change]] of Object.entries(onText)) {
    it(`sees a Text's ${name}`, () => check(node, () => change(node)));
  }

  const onRaw: Record<string, (t: Konva.Text) => void> = {
    text: (t) => t.text("other"),
    fontSize: (t) => t.fontSize(9),
    fontFamily: (t) => t.fontFamily("monospace"),
    fontStyle: (t) => t.fontStyle("bold"),
    fontVariant: (t) => t.fontVariant("small-caps"),
    lineHeight: (t) => t.lineHeight(2),
    letterSpacing: (t) => t.letterSpacing(3),
    padding: (t) => t.padding(6),
    wrap: (t) => t.wrap("char"),
    ellipsis: (t) => t.ellipsis(true),
    height: (t) => t.height(20),
  };
  for (const [name, change] of Object.entries(onRaw)) {
    it(`sees a raw Konva.Text's ${name}`, () => {
      const node = new Konva.Text({ text: LONG, fontSize: 20 });
      check(node, () => change(node));
    });
  }

  it("sees a raw shape's width and height, one at a time", () => {
    const wide = new Konva.Rect({ width: 10, height: 10 });
    check(wide, () => wide.width(20));
    const tall = new Konva.Rect({ width: 10, height: 10 });
    check(tall, () => tall.height(20));
  });

  it("sees a line's width and height, one at a time", () => {
    const wide = new Line({ points: [0, 0, 10, 10] });
    check(wide, () => wide.points([0, 0, 20, 10]));
    const tall = new Line({ points: [0, 0, 10, 10] });
    check(tall, () => tall.points([0, 0, 10, 20]));
  });

  it("sees a bitmap's width and height, one at a time", () => {
    for (const side of ["naturalWidth", "naturalHeight"]) {
      const a = picture(20, 20);
      const image = new Image({ src: a });
      check(image, () => Object.assign(a, { [side]: 30 }));
      const b = picture(20, 20);
      const raw = new Konva.Image({ image: b });
      check(raw, () => Object.assign(b, { [side]: 30 }));
    }
  });

  it("sees a child replaced by one just like it", () => {
    const old = new Rect({ width: 10, height: 10 });
    const next = new Rect({ width: 10, height: 10 });
    const root = new Flex({ padding: 8 });
    root.add(old);
    const { comp } = mount(root);
    const swap = () => {
      old.remove();
      root.add(next);
    };
    expect(reruns(comp, root, swap)).toBe(true);
    expect(box(next)).toEqual([8, 8, 10, 10]);
  });
});

describe("sizes read between frames", () => {
  it("measures and reads the size a change just made", () => {
    const text = new Text({ text: LONG, fontSize: 20 });
    const root = new Flex({ width: 300, flexDirection: "column" });
    root.add(text);
    mount(root);
    const tall = root.height();
    text.setText("short");
    expect(root.height()).toBeLessThan(tall);
    text.setText(LONG);
    expect(text.measure().height).toBe(tall);
  });

  it("measures another frame and comes back", () => {
    const rect = new Rect({ width: 10, height: 10 });
    const root = new Flex({});
    root.add(rect);
    const { comp, seq } = mount(root);
    seq.register((f) => rect.width(10 + f));
    comp.setFrame(5);
    expect(root.measure({ at: 20 }).width).toBe(30);
    expect(root.width()).toBe(15);
    comp.setFrame(6);
    expect(root.width()).toBe(16);
  });

  it("lays out a root inside a clip when its first frame comes", () => {
    const root = new Flex({ gap: 5 });
    root.add(new Rect({ width: 10, height: 10 }), new Rect({ width: 10, height: 10 }));
    const clip = new Clip({ from: 10, durationInFrames: 5 });
    clip.add(root);
    const { comp } = mount(clip);
    comp.setFrame(12);
    expect(root.width()).toBe(25);
  });

  it("gives a clone its own layout", () => {
    const root = new Flex({ gap: 5 });
    root.add(new Rect({ width: 10, height: 10 }), new Rect({ width: 10, height: 10 }));
    const { comp, seq } = mount(root);
    const copy = root.clone() as Flex;
    seq.add(copy);
    comp.setFrame(5);
    copy.setAttr("gap", 50);
    comp.setFrame(6);
    expect([root, copy].map((r) => r.getChildren()[1]?.x())).toEqual([15, 60]);
  });
});

describe("a node that doesn't say what it measures from", () => {
  class Odd extends Konva.Group implements KMLayoutNode {
    readonly _kmRole = "leaf" as const;
    side = 10;
    _kmMeasure(node: FlexilyNode): void {
      node.setWidth(this.side);
      node.setHeight(this.side);
    }
    _kmPlace(b: LayoutBox): void {
      this.setAttrs({ x: b.left, y: b.top, width: b.width, height: b.height });
    }
  }
  class WideRect extends Rect {
    side = 10;
    override _kmMeasure(node: FlexilyNode): void {
      node.setWidth(this.side);
    }
  }
  class TallText extends Text {
    side = 10;
    override _measureForFlex() {
      return { width: this.side, height: this.side };
    }
  }

  it("is laid out every frame", () => {
    for (const node of [new Odd(), new WideRect({}), new TallText({ text: "" })]) {
      const root = new Flex({});
      root.add(node);
      const { comp } = mount(root);
      node.side = 99;
      comp.setFrame(9);
      expect(root.width()).toBe(99);
    }
  });

  it("places again a Text subclass with its own placing", () => {
    let placed = 0;
    class Placed extends Text {
      override _kmPlace(b: LayoutBox): void {
        super._kmPlace(b);
        placed += 1;
      }
    }
    const root = new Flex({});
    root.add(new Placed({ text: "one" }));
    const { comp } = mount(root);
    placed = 0;
    comp.setFrame(9);
    expect(placed).toBe(1);
  });

  it("keeps a node that adjusts the box it is handed where it put itself", () => {
    const nudge = (b: LayoutBox) => {
      b.left += 10;
      b.width += 1;
    };
    class NudgedRect extends Rect {
      override _kmPlace(b: LayoutBox): void {
        nudge(b);
        super._kmPlace(b);
      }
    }
    class NudgedText extends Text {
      override _kmPlace(b: LayoutBox): void {
        nudge(b);
        super._kmPlace(b);
      }
    }
    class NudgedBlock extends Block {
      override _kmPlace(b: LayoutBox): void {
        nudge(b);
        super._kmPlace(b);
      }
    }
    class NudgedAgain extends Rect implements KMLayoutNode {
      _kmPlaceAgain(b: LayoutBox): void {
        nudge(b);
        super._kmPlace(b);
      }
    }
    const size = { width: 30, height: 20 };
    for (const node of [
      new NudgedRect(size),
      new NudgedText({ ...size, text: "one" }),
      new NudgedBlock(size),
      new NudgedAgain(size),
    ]) {
      const root = new Flex({});
      root.add(node);
      const { comp } = mount(root);
      for (const frame of [3, 4, 5]) {
        comp.setFrame(frame);
        expect(node.x()).toBe(10);
      }
    }
  });
});
