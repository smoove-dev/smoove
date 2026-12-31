import { Easing, Group, Line, Rect } from "@smoove/core";
import SpaceMono from "@smoove/google-fonts/space-mono";
import { type Canvas, cover, hebrew, kicks, move, pop, word } from "../../kit";
import { formatEndDate, formatPrice, readableOn, savingText } from "../logic";
import type { SaleAdProps } from "../presets";
import { beat, LIFT } from "../timing";

const PAPER = "#fbf8f1";
const INK = "#1c1a17";
const TEETH = 22;
const TORN = beat(4);

/** A till prints the offer, one line on every beat. */
export function receipt({ comp, scene, props, width, height, u }: Canvas<SaleAdProps>): void {
  scene.add(new SpaceMono({ weights: ["700"], styles: ["normal"] }), ...hebrew());

  const tall = height > width;
  const wide = width > height;
  // The color of the shop shows behind the paper once the photo makes room.
  const back = new Rect({ width, height });
  const frame = new Group({ clip: { x: 0, y: 0, width: wide ? width * 0.68 : width, height } });
  const picture = cover(props.photo, wide ? width * 0.68 : width, height);
  frame.add(picture);
  const paperWidth = (tall ? 800 : 640) * u;
  const s = paperWidth / 640;
  const paperHeight = 900 * s;
  const left = wide ? width * 0.56 : tall ? (width - paperWidth) / 2 : width - paperWidth - 40 * u;
  // Where the paper stops, with its foot still in the printer.
  const top = height - 850 * s;

  const paper = new Group({ x: left });
  const teeth = Array.from({ length: TEETH + 1 }, (_, i) => [
    (paperWidth * i) / TEETH,
    i % 2 === 0 ? 0 : 16 * s,
  ]).flat();
  paper.add(
    new Line({
      points: [...teeth, paperWidth, paperHeight, 0, paperHeight],
      closed: true,
      fill: PAPER,
    }),
  );
  scene.add(back, frame, paper);

  const line = () => {
    const node = word("Space Mono", "700");
    paper.add(node.node);
    return node;
  };
  const shop = line();
  const rows = Array.from({ length: 3 }, () => ({ name: line(), value: line() }));
  const total = { name: line(), value: line() };
  const until = line();
  for (const y of [190, 400]) {
    paper.add(
      new Line({
        points: [40 * s, y * s, paperWidth - 40 * s, y * s],
        stroke: INK,
        strokeWidth: 4 * s,
        dash: [14 * s, 10 * s],
      }),
    );
  }
  // A barcode, from the letters of the name
  const bars = Array.from(
    { length: 46 },
    () => new Rect({ y: 742 * s, height: 84 * s, fill: INK }),
  );
  paper.add(...bars);

  const stamp = new Group({ x: paperWidth * 0.3, y: 505 * s });
  const ring = new Rect({ cornerRadius: 18 * s, strokeWidth: 9 * s });
  const stamped = word("Space Mono", "700");
  stamp.add(ring, stamped.node);
  paper.add(stamp);

  scene.register((at) => {
    const ad = comp.props.get();
    const onPaper = readableOn(ad.brand) === "#ffffff" ? ad.brand : INK;
    const saving = savingText(ad);

    // The paper comes out in steps, and stops for a moment after each line.
    const steps = [0, 200, 260, 320, 390, 660, 850];
    const starts = [0, beat(-4), beat(-3), beat(-2), beat(-1), LIFT, beat(2)];
    const out = starts.reduce((sum, start, i) => {
      const length = i === 0 ? 0 : (steps[i] ?? 0) - (steps[i - 1] ?? 0);
      return sum + length * move(at, [start, start + 9], [0, 1], Easing.out(Easing.quad));
    }, 0);
    const torn = pop(at, TORN, 160, 12);
    paper.y(height + (top - height) * (out / 850) - torn * 36 * s);
    paper.x(left + torn * (wide ? -20 : 0) * u);
    paper.rotation(-3.2 * torn);

    picture.setAttr("objectPosition", ad.focus);
    picture.origin(ad.focus);
    const zoom =
      move(at, [0, 300], [1.18, 1.04], Easing.linear) + 0.05 * kicks(at, [LIFT, beat(2), TORN]);
    picture.scale({ x: zoom, y: zoom });
    back.fill(ad.brand);
    // Out of the way of the paper, so the product isn't behind it
    const aside = move(at, [20, 90], [0, 1], Easing.inOut(Easing.cubic));
    if (tall) frame.y(-height * 0.16 * aside);
    else if (!wide) frame.x(-width * 0.24 * aside);

    const inner = paperWidth - 80 * s;
    shop.set({
      text: ad.shop.toUpperCase(),
      size: 92 * s,
      fill: INK,
      x: paperWidth / 2,
      y: 64 * s,
      align: "center",
      within: inner,
    });
    const entries: [string, string][] = [
      [ad.product, ""],
      ["Price", formatPrice(ad.oldPrice, ad.currency)],
      [ad.note || "Sale", saving && `-${formatPrice(ad.oldPrice - ad.newPrice, ad.currency)}`],
    ];
    rows.forEach(({ name, value }, i) => {
      const [label, amount] = entries[i] ?? ["", ""];
      const y = (214 + i * 60) * s;
      const { width: used } = value.set({
        text: amount,
        size: 40 * s,
        fill: INK,
        x: paperWidth - 40 * s,
        y,
        align: "right",
      });
      name.set({
        text: label,
        size: 40 * s,
        fill: INK,
        x: 40 * s,
        y,
        within: inner - used - 20 * s,
      });
    });
    total.name.set({ text: "TOTAL", size: 46 * s, fill: INK, x: 40 * s, y: 430 * s });
    const beatPush = 1 + 0.08 * kicks(at, [beat(2), beat(3), TORN, beat(5), beat(6), beat(8)]);
    const price = formatPrice(ad.newPrice, ad.currency);
    total.value.set({
      text: price,
      size: 210 * s * beatPush,
      fill: onPaper,
      x: paperWidth / 2,
      y: (575 - 105 * beatPush) * s,
      align: "center",
      within: inner * beatPush,
    });
    const ends = formatEndDate(ad.endDate);
    until.set({
      text: ends && `Until ${ends}`,
      size: 40 * s,
      fill: INK,
      x: paperWidth / 2,
      y: 684 * s,
      align: "center",
      within: inner,
    });

    let x = 40 * s;
    const unit = inner / 92;
    bars.forEach((bar, i) => {
      const code = ad.product.charCodeAt(i % Math.max(1, ad.product.length)) || 3;
      const thick = 1 + ((code * (i + 3)) % 3) * 0.5;
      bar.setAttrs({ x, width: Math.max(0, Math.min(thick * unit, paperWidth - 40 * s - x)) });
      x += (thick + 0.55) * unit;
    });

    // The stamp lands across the corner of the paper
    const hit = pop(at, beat(5), 300, 16);
    stamp.visible(at >= beat(5) && saving !== "");
    const size = 74 * s;
    const { width: long } = stamped.set({
      text: saving.toUpperCase(),
      size,
      fill: ad.brand,
      y: -size / 2,
    });
    stamped.node.x(-long / 2);
    ring.setAttrs({
      x: -long / 2 - 26 * s,
      y: -size * 0.78,
      width: long + 52 * s,
      height: size * 1.56,
      stroke: ad.brand,
      fill: readableOn(ad.brand),
    });
    stamp.position({ x: paperWidth * 0.36, y: 26 * s });
    stamp.rotation(-9);
    stamp.scale({ x: 2 - hit, y: 2 - hit });
    stamp.opacity(Math.min(1, hit * 2));
  });
}
