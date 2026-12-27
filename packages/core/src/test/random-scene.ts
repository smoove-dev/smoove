import type Konva from "konva";

/**
 * Random layouts that change at random, for comparing two ways of laying out.
 * The same seed gives the same scene and the same change on the same frame, so
 * two copies can be driven side by side. Takes `core` as an argument so a script
 * can hand it another build.
 */

type Core = typeof import("../index.js");
type KonvaModule = typeof Konva;
// biome-ignore lint/suspicious/noExplicitAny: every kind of node, poked at through its attrs.
type AnyNode = any;

function mulberry(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEXTS = ["Hi", "A few words", "Some longer words that wrap", "שלום world", "one\ntwo", ""];
const SIZES = [undefined, "auto", 0, 24, 60.5, "30%", "100%"];
const EDGES = [undefined, 0, 5, [2, 6], [1, 2, 3, 4], { left: 8, top: 1 }];
const DIRECTIONS = ["row", "column", "row-reverse", "column-reverse"];
const JUSTIFY = ["flex-start", "center", "flex-end", "space-between", "space-evenly"];
const ALIGN = [undefined, "flex-start", "center", "flex-end", "stretch"];

export const DURATION = 40;

export function randomScene(core: Core, konva: KonvaModule, seed: number) {
  const rand = mulberry(seed);
  const pick = <T>(list: readonly T[], r = rand): T => list[Math.floor(r() * list.length)] as T;
  const comp = new core.Composition({
    id: `random-${seed}`,
    width: 400,
    height: 300,
    fps: 30,
    durationInFrames: DURATION,
  });
  const seq = new core.Sequence();
  const containers: AnyNode[] = [];
  const nodes: AnyNode[] = [];

  const picture = (): AnyNode => {
    const el = konva.Util.createCanvasElement();
    el.width = 1;
    el.height = 1;
    return Object.assign(el, { naturalWidth: 40, naturalHeight: 20 });
  };

  const childProps = () => ({
    width: pick(SIZES),
    height: pick(SIZES),
    flexGrow: pick([undefined, undefined, 0, 1]),
    flexShrink: pick([undefined, 0, 1]),
    margin: structuredClone(pick(EDGES)),
    alignSelf: pick([undefined, undefined, "center", "stretch"]),
  });

  const leaf = (): AnyNode => {
    const props = childProps() as AnyNode;
    const kind = Math.floor(rand() * 9);
    if (kind <= 2) {
      return new core.Text({
        ...props,
        text: pick(TEXTS),
        fontSize: pick([12, 17.5]),
        maxWidth: pick([undefined, undefined, 50]),
        maxLines: pick([undefined, undefined, 1]),
        align: pick([undefined, "center"]),
        fitText: pick([undefined, undefined, undefined, { min: 6, max: 20, step: 4 }]),
        typewriter: pick([undefined, undefined, { step: 0.5 }, { step: 1, reserveHeight: false }]),
        highlights: pick([undefined, [{ start: 0, end: 3, background: "red", color: "blue" }]]),
      } as AnyNode);
    }
    if (kind === 3) return new core.Rect(props);
    if (kind === 4) return new core.Circle({ ...props, radius: 9 });
    if (kind === 5) return new core.Image({ ...props, src: picture() });
    if (kind === 6) return new konva.Text({ text: pick(TEXTS), fontSize: 12 });
    if (kind === 7) return new konva.Rect({ width: 14, height: 9 });
    return new core.Star({ ...props, numPoints: 5, innerRadius: 4, outerRadius: 8 });
  };

  const container = (depth: number): AnyNode => {
    const Kind = pick([core.Flex, core.Block]) as AnyNode;
    const node = new Kind({
      ...childProps(),
      flexDirection: pick(DIRECTIONS),
      justifyContent: pick(JUSTIFY),
      alignItems: pick(ALIGN),
      gap: pick([undefined, 3]),
      padding: structuredClone(pick(EDGES)),
      direction: pick([undefined, undefined, undefined, "rtl", "ltr"]),
      borderSize: pick([undefined, 2]),
      background: "red",
    });
    containers.push(node);
    const count = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const r = rand();
      let child: AnyNode;
      if (depth > 0 && r < 0.35) child = container(depth - 1);
      else if (depth > 0 && r < 0.45) {
        // A root of its own, behind a group no layout looks into.
        child = pick([
          () => new core.Group({ width: 20, height: 20 }),
          () => new core.Clip({ from: 5, durationInFrames: 20 }),
        ])();
        child.add(container(depth - 1));
      } else child = leaf();
      nodes.push(child);
      node.add(child);
    }
    return node;
  };

  const roots = [container(2), container(1)];
  seq.add(...(roots as [AnyNode, AnyNode]));

  /** One random change. Returns what it did, for a failing test to print. */
  const change = (r: () => number): string => {
    const box = pick(containers, r);
    const node = pick(nodes, r);
    const set = (target: AnyNode, key: string, value: unknown) => {
      target.setAttr(key, value);
      return `${target.getClassName()}.${key} = ${JSON.stringify(value)}`;
    };
    const kinds: (() => string)[] = [
      () => set(box, "gap", pick([undefined, 0, 4, 9], r)),
      () => set(box, "padding", structuredClone(pick(EDGES, r))),
      () => set(box, "direction", pick([undefined, "rtl", "ltr"], r)),
      () => set(box, "flexDirection", pick(DIRECTIONS, r)),
      () => set(box, "justifyContent", pick(JUSTIFY, r)),
      () => set(box, "alignItems", pick(ALIGN, r)),
      () => set(box, "borderSize", pick([undefined, 1, 4], r)),
      () => set(box, "background", pick(["red", "blue"], r)),
      () => set(node, "flexGrow", pick([undefined, 0, 1, 2], r)),
      () => set(node, "margin", structuredClone(pick(EDGES, r))),
      () => set(node, "alignSelf", pick([undefined, "auto", "center", "flex-end"], r)),
      () => set(node, "visible", pick([true, true, false], r)),
      () => set(node, "opacity", r()),
      () => set(node, "x", 200 * r()),
      () => set(node, "y", 200 * r()),
      () => set(node, "scaleX", 1 + r()),
      () => {
        const size = pick(SIZES, r) ?? 11;
        // Only smoove nodes take `%` and "auto".
        if (typeof size === "number" || node._kmPlace) node.width(size);
        return `width ${size}`;
      },
      () => {
        const size = pick(SIZES, r) ?? 11;
        if (typeof size === "number" || box._kmPlace) box.height(size);
        return `height ${size}`;
      },
      () => {
        const { padding } = box.attrs;
        if (Array.isArray(padding)) padding[0] = 13 * r();
        return "padding in place";
      },
      () => {
        const text = pick(TEXTS, r);
        if (node.setText && node._kmPlace) node.setText(text);
        else if (node instanceof konva.Text) node.text(text);
        return `text ${text}`;
      },
      () => {
        const size = pick([9, 14, 21], r);
        if (node.setFontSize) node.setFontSize(size);
        else if (node instanceof konva.Text) node.fontSize(size);
        else if (node instanceof konva.Circle) node.radius(size);
        return `font size or radius ${size}`;
      },
      () => {
        if (node.setText && node._kmPlace) return set(node, "maxLines", pick([undefined, 1, 2], r));
        return "nothing";
      },
      () => {
        if (node.setText && node._kmPlace) return set(node, "maxWidth", pick([undefined, 30], r));
        return "nothing";
      },
      () => {
        node.moveToTop();
        return "to top";
      },
      () => {
        if (!box.isAncestorOf(node) && node !== box && !node.isAncestorOf?.(box)) box.add(node);
        return "move to another container";
      },
      () => {
        comp.width(pick([400, 320], r));
        return "stage width";
      },
      () => {
        const read = [box.width(), node.height(), node.measure?.().width];
        return `read ${read.length} sizes`;
      },
    ];
    return pick(kinds, r)();
  };

  /** Changes made by an updater on frame `f`, most frames having none. */
  const log: string[] = [];
  const script = (f: number): void => {
    const r = mulberry(seed * 1000 + f);
    const count = r() < 0.5 ? 0 : 1 + Math.floor(r() * 3);
    for (let i = 0; i < count; i++) log.push(`${f}: ${change(r)}`);
  };
  seq.register(script);
  comp.add(seq);

  return { comp, seq, roots, containers, log, change, rand: mulberry(seed + 1) };
}

/**
 * The frames to visit: forward, a few seeks, then backwards. Never the same one
 * twice in a row, which `setFrame` may ignore.
 */
export function playOrder(seed: number): number[] {
  const r = mulberry(seed + 7);
  const forward = Array.from({ length: 12 }, (_, i) => i + 1);
  const seeks = Array.from({ length: 5 }, () => Math.floor(r() * DURATION));
  const back = Array.from({ length: 8 }, (_, i) => 30 - i);
  const order = [...forward, ...seeks, ...back];
  return order.filter((frame, i) => frame !== order[i - 1]);
}

/** Every attribute of every node, the private ones inside a Text or Block too. */
export function dump(root: AnyNode): string {
  const lines: string[] = [];
  const walk = (node: AnyNode, depth: number): void => {
    const attrs: Record<string, unknown> = {};
    for (const key of Object.keys(node.attrs).sort()) {
      const value = node.attrs[key];
      if (typeof value === "function") attrs[key] = "fn";
      else if (key !== "image") attrs[key] = value;
    }
    const wrapped = node.textArr?.map((l: { text: string; width: number }) => [l.text, l.width]);
    const measured = node._kmMeasureLines?.();
    lines.push(
      `${" ".repeat(depth)}${node.getClassName()} ${JSON.stringify({ attrs, wrapped, measured })}`,
    );
    for (const child of node.children ?? []) walk(child, depth + 1);
  };
  walk(root, 0);
  return lines.join("\n");
}
