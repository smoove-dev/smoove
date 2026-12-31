import { Easing, Group, Rect } from "@smoove/core";
import Unbounded from "@smoove/google-fonts/unbounded";
import { bigLines } from "../../big-lines";
import { type Canvas, cover, hebrew, kicks, move, pop, word } from "../../kit";
import { formatEndDate, formatPrice, readableOn, savingText } from "../logic";
import type { SaleAdProps } from "../presets";
import { beat } from "../timing";

/** The price falls one step on every beat. */
const STEPS = 6;
const START = beat(0);
const LANDED = beat(STEPS);

/** The color of the shop pours down over the product, and pushes the price down with it. */
export function countdown({ comp, scene, props, width, height, u }: Canvas<SaleAdProps>): void {
  scene.add(new Unbounded({ weights: ["900"], styles: ["normal"] }), ...hebrew());
  const tall = height > width;

  const picture = cover(props.photo, width, height);
  // The number is drawn twice, in one color above the edge and in another below it.
  const above = new Group();
  const back = new Rect({ width, height });
  const over = word("Unbounded", "900");
  const under = word("Unbounded", "900");
  const names = Array.from({ length: 4 }, () => word("Unbounded", "900"));
  above.add(back, over.node, ...names.map(({ node }) => node));
  scene.add(picture, under.node, above);

  const small = () => {
    const line = word("Unbounded", "900");
    scene.add(line.node);
    return line;
  };
  const shop = small();
  const label = small();
  const badge = new Group();
  const badgeBack = new Rect({});
  const badgeText = word("Unbounded", "900");
  badge.add(badgeBack, badgeText.node);
  scene.add(badge);

  scene.register((at) => {
    const ad = comp.props.get();
    const ink = readableOn(ad.brand);
    const saving = savingText(ad);
    const pad = 56 * u;

    // How far the price has come, in steps that each settle before the next
    let fallen = 0;
    for (let i = 0; i < STEPS; i++) fallen += pop(at, beat(i) + (i === 0 ? 8 : 0), 260, 20) / STEPS;
    if (!saving) fallen = Math.min(1, fallen);
    const open = move(at, [0, 16], [0, 1], Easing.out(Easing.back(1.4)));
    const rest = tall ? 0.24 : 0.36;
    const edge = height * (open * rest + (tall ? 0.3 : 0.26) * fallen);

    const zoom = move(at, [0, 300], [1.25, 1.02], Easing.linear) + 0.04 * kicks(at, [LANDED]);
    picture.setAttr("objectPosition", ad.focus);
    picture.origin(ad.focus);
    picture.scale({ x: zoom, y: zoom });
    picture.y(edge * 0.28);
    back.fill(ad.brand);
    above.clip({ x: 0, y: 0, width, height: edge });

    // The name first, then the price takes its place
    const swap = move(at, [START - 8, START], [0, 1], Easing.in(Easing.cubic));
    const room = { width: width - pad * 2, height: height * rest - pad * 2.6 };
    const { lines, size } = bigLines(ad.product, names[0]?.widthOf ?? (() => 1), room);
    names.forEach((line, i) => {
      const enter = pop(at, 8 + i * 5, 200, 18);
      line.set({
        text: lines[i] ?? "",
        size: Math.min(size, 170 * u) * 0.98,
        fill: ink,
        x: pad - swap * width,
        y: pad * 1.9 + i * Math.min(size, 170 * u) + (1 - enter) * height * 0.4,
      });
    });

    const old = Math.round(ad.oldPrice);
    const value =
      fallen >= 0.985 ? ad.newPrice : Math.round(ad.oldPrice + (ad.newPrice - old) * fallen);
    const text = formatPrice(at < LANDED - 4 ? value : ad.newPrice, ad.currency);
    const enter = pop(at, START - 4, 200, 16);
    const push =
      1 +
      0.06 *
        kicks(
          at,
          Array.from({ length: STEPS + 1 }, (_, i) => beat(i)),
        );
    const largest = Math.min(height * 0.42, 430 * u);
    const widest = Math.max(over.widthOf(formatPrice(old, ad.currency)), over.widthOf(text));
    const fits = Math.min(largest, (width - pad * 2) / widest) * push * enter;
    const place = { text, size: fits, x: width / 2, y: edge - fits / 2, align: "center" } as const;
    over.set({ ...place, fill: ink });
    under.set({ ...place, fill: ad.brand });
    over.node.visible(at >= START - 4);
    under.node.visible(at >= START - 4);

    const ends = formatEndDate(ad.endDate);
    const terms = [ad.note, ends && `Until ${ends}`].filter(Boolean).join(". ");
    // Both share the top row, so both get smaller when they don't fit beside each other.
    const topRow = shop.widthOf(ad.shop) + label.widthOf(terms);
    const topSize = Math.min(40 * u, (width - pad * 3) / topRow);
    shop.set({
      text: ad.shop,
      size: topSize,
      fill: ink,
      x: pad,
      y: 44 * u - (1 - open) * 120 * u,
    });
    const later = move(at, [LANDED + 6, LANDED + 18]);
    label.set({
      text: terms,
      size: topSize,
      fill: ink,
      x: width - pad,
      y: 44 * u,
      align: "right",
    });
    label.node.opacity(later);

    const land = pop(at, LANDED, 220, 13);
    const badgeSize = 74 * u;
    const { width: long } = badgeText.set({
      text: saving,
      size: badgeSize,
      fill: ad.brand,
      within: width * 0.7,
    });
    badge.visible(at >= LANDED && saving !== "");
    badgeText.node.position({ x: -long / 2, y: -badgeSize / 2 });
    badgeBack.setAttrs({
      x: -long / 2 - 44 * u,
      y: -70 * u,
      width: long + 88 * u,
      height: 140 * u,
      cornerRadius: 70 * u,
      fill: ink,
    });
    badge.position({ x: width / 2, y: height - 130 * u + (1 - land) * 320 * u });
    badge.rotation((1 - land) * 20);
  });
}
