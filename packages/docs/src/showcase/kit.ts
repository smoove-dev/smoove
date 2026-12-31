import {
  type Composition,
  Easing,
  Font,
  Group,
  Image,
  interpolate,
  type Sequence,
  spring,
  Text,
} from "@smoove/core";
import Heebo from "@smoove/google-fonts/heebo";
import { textDirection } from "./direction";

/** What a template draws on. `u` is 1 when the short side is 1080 pixels. */
export type Canvas<P extends Record<string, unknown>> = {
  comp: Composition<P>;
  scene: Sequence;
  /** The props it is built with. Read the live ones from `comp.props`. */
  props: P;
  width: number;
  height: number;
  u: number;
};

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** From `a` to `b` between two frames, and still before and after. */
export function move(
  at: number,
  [from, to]: [number, number],
  [a, b]: [number, number] = [0, 1],
  easing: (t: number) => number = Easing.out(Easing.cubic),
): number {
  return interpolate(at, [from, to], [a, b], { ...clamp, easing });
}

/** 0 before a frame, then up to 1 with a small bounce. */
export function pop(at: number, from: number, stiffness = 240, damping = 15): number {
  if (at < from) return 0;
  return spring({ frame: at, fps: 30, delay: from, config: { stiffness, damping, mass: 0.6 } });
}

/** A push that fades after every hit. */
export function kicks(at: number, hits: number[], fade = 5): number {
  return hits.reduce((sum, hit) => sum + (at >= hit ? Math.exp(-(at - hit) / fade) : 0), 0);
}

/** The display fonts have no Hebrew letters and no shekel sign. */
const HEBREW = /[\p{Script=Hebrew}₪]/u;

/** Hebrew letters and the shekel sign, then the digits and Latin letters beside them. */
export function hebrew(): Font[] {
  const heavy = { weights: ["900"], styles: ["normal"] } as const;
  const src = new Heebo(heavy).faces[0]?.src ?? "";
  return [
    new Heebo({ ...heavy, subset: "hebrew" }),
    // One family can't hold two files of the same weight, so this one has its own name.
    new Font({ family: "Heebo Latin", faces: [{ weight: "900", style: "normal", src }] }),
  ];
}

export type Look = {
  text: string;
  size: number;
  fill: string;
  x?: number;
  /** The top of the line. */
  y?: number;
  align?: "left" | "center" | "right";
  /** The most room there is. The text gets smaller to fit. */
  within?: number;
};

/**
 * One line of text whose words, size and color can change on every frame. It is
 * laid out once at 100 pixels and scaled, so growing costs nothing.
 */
export function word(fontFamily: string, fontStyle = "normal") {
  const text = (family: string, style: string) =>
    new Text({
      text: "",
      fontFamily: family,
      fontStyle: style,
      fontSize: 100,
      lineHeight: 1,
      wrap: "none",
      ellipsis: false,
    });
  const latin = text(fontFamily, fontStyle);
  const other = text("Heebo, Heebo Latin", "900");
  const node = new Group();
  node.add(latin, other);
  /** Shows the text in the font that has its letters. */
  const write = (value: string) => {
    const isHebrew = HEBREW.test(value);
    const shown = isHebrew ? other : latin;
    shown.setAttrs({ direction: textDirection(value) });
    shown.setText(value);
    latin.visible(!isHebrew);
    other.visible(isHebrew);
    return shown;
  };
  return {
    node,
    /** How wide a text is at size 1. */
    widthOf(text: string): number {
      return write(text).width() / 100;
    },
    set({ text, size, fill, x = 0, y = 0, align = "left", within }: Look) {
      const shown = write(text);
      shown.setFill(fill);
      const natural = shown.width() / 100;
      const fits = within && natural > 0 ? Math.min(size, within / natural) : size;
      const width = natural * fits;
      const shift = align === "center" ? width / 2 : align === "right" ? width : 0;
      node.scale({ x: fits / 100, y: fits / 100 });
      node.position({ x: x - shift, y });
      return { width, size: fits };
    },
  };
}
export type Word = ReturnType<typeof word>;

/** A photo that fills its box, whatever its own shape. */
export const cover = (src: string, width: number, height: number) =>
  new Image({ src, width, height, objectFit: "cover" });
