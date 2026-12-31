import { Easing, Group, Image, interpolate, Line, Rect, spring } from "@smoove/core";
import Anton from "@smoove/google-fonts/anton";
import { bigLines } from "../../big-lines";
import { type Canvas, clamp, hebrew, word } from "../../kit";
import {
  formatEndDate,
  formatPrice,
  percentOff,
  readableOn,
  type Shape,
  savingText,
} from "../logic";
import type { SaleAdProps } from "../presets";
import { beat, LENGTH, LIFT } from "../timing";

const FPS = 30;

const NAME = beat(-3);
const OLD_PRICE = LIFT;
const CUT = beat(1);
const NEW_PRICE = beat(2);
const SAVING = beat(3);
const ENDING = beat(6);
const PUNCHES = [NAME, NEW_PRICE, SAVING, beat(4), beat(5), ENDING, beat(8), beat(10)];

const STRIPS = 5;
/** Everything leans the same way. */
const LEAN = -5;

/** Where things go, as shares of the frame. */
const LAYOUT: Record<
  Shape,
  {
    /** The left edge of the photo. */
    photo: number;
    /** The box for the big lines. */
    text: { width: number; height: number };
    /** The middle of the running line. */
    ticker: number;
  }
> = {
  square: { photo: 0, text: { width: 0.72, height: 0.34 }, ticker: 0.93 },
  story: { photo: 0, text: { width: 0.84, height: 0.26 }, ticker: 0.83 },
  wide: { photo: 0.34, text: { width: 0.46, height: 0.52 }, ticker: 0.92 },
};

/** Everything is slammed on in strips of tape. */
export function tape({ comp, scene, props, width, height, u }: Canvas<SaleAdProps>): void {
  const { shape, photo } = props;
  const layout = LAYOUT[shape];
  scene.add(new Anton({ weights: ["400"], styles: ["normal"] }));
  scene.add(...hebrew());
  const ruler = word("Anton");
  const { widthOf } = ruler;

  const back = new Rect({ width, height });
  scene.add(back);

  // The photo is cut into strips that drop in and out one after the other.
  const photoX = Math.round(width * layout.photo);
  const photoWidth = width - photoX;
  const strips = Array.from({ length: STRIPS }, (_, i) => {
    const left = Math.round((photoWidth * i) / STRIPS);
    const right = Math.round((photoWidth * (i + 1)) / STRIPS);
    const strip = new Group({
      x: photoX,
      clip: { x: left, y: 0, width: right - left + (i < STRIPS - 1 ? 1 : 0), height },
    });
    const picture = new Image({ src: photo, width: photoWidth, height, objectFit: "cover" });
    strip.add(picture);
    scene.add(strip);
    return { strip, picture, side: i % 2 === 0 ? -1 : 1 };
  });

  // The old price, in two halves that come apart where the line cuts it.
  const slope = Math.tan((-LEAN * 2 * Math.PI) / 180) * (width / 2);
  const halves = [-1, 1].map((side) => {
    const half = new Group({
      clipFunc: (ctx: {
        moveTo(x: number, y: number): void;
        lineTo(x: number, y: number): void;
      }) => {
        const edge = side * height * 1.5;
        ctx.moveTo(-width, height / 2 + slope * 2);
        ctx.lineTo(width * 2, height / 2 - slope * 2);
        ctx.lineTo(width * 2, height / 2 + edge);
        ctx.lineTo(-width, height / 2 + edge);
      },
    });
    const label = word("Anton");
    half.add(label.node);
    scene.add(half);
    return { half, label, side };
  });
  const blade = new Line({ strokeWidth: 26 * u, points: [] });
  scene.add(blade);

  // A line that runs along the bottom.
  const ticker = new Group({ x: width / 2, y: height * layout.ticker, rotation: LEAN });
  const tickerHeight = 128 * u;
  const tickerBack = new Rect({
    x: -width,
    y: -tickerHeight / 2,
    width: width * 2,
    height: tickerHeight,
  });
  const tickerText = word("Anton");
  ticker.add(tickerBack, tickerText.node);

  // Everything else is said on strips of tape, stacked up from above that line.
  const stack = new Group({
    x: width * 0.05,
    y: height * layout.ticker - tickerHeight / 2 + slope * 0.9 - 26 * u,
    rotation: LEAN,
  });
  scene.add(stack, ticker);
  const strip = () => {
    const node = new Group();
    const paper = new Rect({});
    const label = word("Anton");
    node.add(paper, label.node);
    stack.add(node);
    return { node, paper, label };
  };
  type Tape = ReturnType<typeof strip>;
  const PAD = 0.18;
  const TALL = 1.24;
  /** Write on a tape. `bottom` is how far it is above the bottom of the stack. */
  const write = (
    { node, paper, label }: Tape,
    text: string,
    size: number,
    bottom: number,
    [color, ink]: [string, string],
    left = 0,
  ) => {
    const { width: written } = label.set({
      text,
      size,
      fill: ink,
      x: left + PAD * size,
      y: -size * ((TALL + 1) / 2),
    });
    const wide = written + PAD * 2 * size;
    paper.setAttrs({ x: left, y: -size * TALL, width: wide, height: size * TALL, fill: color });
    node.position({ x: 0, y: -bottom });
  };
  /** Slam a tape down, and rip it off again. */
  const slap = ({ node }: Tape, at: number, from: number, until = LENGTH + 1) => {
    const down = spring({
      frame: at,
      fps: FPS,
      delay: from,
      config: { damping: 15, stiffness: 260, mass: 0.6 },
    });
    const off = interpolate(at, [until, until + 6], [0, 1], {
      ...clamp,
      easing: Easing.in(Easing.quad),
    });
    node.visible(at >= from && off < 1);
    node.scale({ x: 1.7 - 0.7 * down, y: 1.7 - 0.7 * down });
    node.rotation((1 - down) * 9);
    node.x(-off * width);
  };

  const names = Array.from({ length: 4 }, strip);
  const nameTag = strip();
  const oldTag = strip();
  const oldLine = new Rect({ height: 9 * u, cornerRadius: 4 * u });
  oldTag.node.add(oldLine);
  const priceTag = strip();
  const noteTag = strip();
  const untilTag = strip();
  const shopTag = strip();

  scene.register((at) => {
    const ad = comp.props.get();
    const ink = readableOn(ad.brand);
    const loud: [string, string] = [ad.brand, ink];
    const quiet: [string, string] = [ink, ad.brand];
    const percent = percentOff(ad.oldPrice, ad.newPrice);
    const nowPrice = formatPrice(ad.newPrice, ad.currency);
    const oldPrice = formatPrice(ad.oldPrice, ad.currency);
    const product = ad.product.toUpperCase();
    const room = { width: width * layout.text.width, height: height * layout.text.height };
    /** The largest size of one line in the room for text. */
    const largest = (text: string, most: number, share = 1) =>
      Math.min(most * u, (room.width * share) / (widthOf(text) + PAD * 2));

    back.fill(ad.brand);

    // Photo
    const kick = PUNCHES.reduce(
      (sum, hit) => sum + (at >= hit ? 0.07 * Math.exp(-(at - hit) / 5) : 0),
      0,
    );
    const zoom = interpolate(at, [0, NAME, LENGTH], [1.35, 1.1, 1.02], clamp) + kick;
    strips.forEach(({ strip, picture, side }, i) => {
      const drop = (delay: number) =>
        spring({ frame: at, fps: FPS, delay, config: { damping: 17, stiffness: 190, mass: 0.7 } });
      const leave = interpolate(at, [OLD_PRICE - 6 + i * 2, OLD_PRICE + 3 + i * 2], [0, 1], {
        ...clamp,
        easing: Easing.in(Easing.cubic),
      });
      const away = at < CUT ? 1 - drop(i * 4 - 3) + leave : 1 - drop(NEW_PRICE - 9 + i * 2);
      strip.y(side * away * height * 1.05);
      picture.setAttr("objectPosition", ad.focus);
      picture.origin(ad.focus);
      picture.scale({ x: zoom, y: zoom });
    });

    // Name
    const { lines, size } = bigLines(product, (text) => widthOf(text) + PAD * 2, {
      width: room.width,
      height: room.height / TALL,
    });
    const nameSize = Math.min(size, 250 * u);
    names.forEach((line, i) => {
      const text = lines[i] ?? "";
      const below = lines.length - 1 - i;
      write(line, text, nameSize, below * nameSize * TALL, i % 2 === 0 ? loud : quiet);
      slap(line, at, NAME + i * 9, OLD_PRICE - 7);
      if (!text) line.node.visible(false);
    });

    // Old price, cut in two
    const shout = percent ? oldPrice : nowPrice;
    const shoutSize = Math.min((width * 0.9) / widthOf(shout), height * 0.62);
    const slam = spring({
      frame: at,
      fps: FPS,
      delay: OLD_PRICE,
      config: { damping: 14, stiffness: 240, mass: 0.6 },
    });
    const apart = interpolate(at, [CUT, NEW_PRICE + 2], [0, 1], {
      ...clamp,
      easing: Easing.in(Easing.quad),
    });
    for (const { half, label, side } of halves) {
      half.visible(at >= OLD_PRICE && apart < 1);
      const size = shoutSize * (1.5 - 0.5 * slam);
      label.set({
        text: shout,
        size,
        fill: ink,
        x: width / 2,
        y: height / 2 - size / 2,
        align: "center",
      });
      // With nothing to cut, both halves go the same way.
      const way = percent ? side : -1;
      half.position({ x: way * apart * width * 0.12, y: way * apart * height * 0.95 });
      half.rotation(percent ? -side * apart * 7 : 0);
    }
    const stroke = interpolate(at, [CUT - 5, CUT], [0, 1], clamp);
    blade.visible(percent !== null && stroke > 0 && at < CUT + 5);
    blade.stroke(ink);
    blade.strokeWidth(26 * u * interpolate(at, [CUT, CUT + 5], [1, 0], clamp));
    blade.points([0, height / 2 + slope, width * stroke, height / 2 + slope - slope * 2 * stroke]);

    // New price
    const priceSize = largest(nowPrice, 380);
    const tagSize = 66 * u;
    write(priceTag, nowPrice, priceSize, 0, loud);
    slap(priceTag, at, NEW_PRICE, LENGTH + 1);
    write(oldTag, oldPrice, tagSize, priceSize * TALL, quiet);
    slap(oldTag, at, NEW_PRICE + 5, ENDING - 7);
    oldLine.setAttrs({
      x: tagSize * PAD * 0.5,
      y: -tagSize * TALL * 0.5 - 4 * u,
      width: oldTag.paper.width() - tagSize * PAD,
      fill: ad.brand,
    });
    if (!percent) oldTag.node.visible(false);
    write(
      noteTag,
      ad.note.toUpperCase(),
      tagSize,
      priceSize * TALL,
      loud,
      percent ? oldTag.paper.width() : 0,
    );
    slap(noteTag, at, NEW_PRICE + 7, ENDING - 7);
    if (!ad.note) noteTag.node.visible(false);
    const nameTagSize = largest(product, 66, 1);
    write(
      nameTag,
      product,
      nameTagSize,
      priceSize * TALL + (percent || ad.note ? tagSize * TALL : 0),
      quiet,
    );
    slap(nameTag, at, NEW_PRICE + 9, ENDING - 8);
    if (!product.trim()) nameTag.node.visible(false);

    // Ending: the price stays, so it can change until the last frame
    const ends = formatEndDate(ad.endDate);
    const until = [ad.note, ends && `Until ${ends}`].filter(Boolean).join(" ").toUpperCase();
    const untilSize = largest(until, 96);
    write(untilTag, until, untilSize, priceSize * TALL, quiet);
    slap(untilTag, at, ENDING);
    if (!until) untilTag.node.visible(false);
    const shop = ad.shop.toUpperCase();
    write(
      shopTag,
      shop,
      largest(shop, 130),
      priceSize * TALL + (until ? untilSize * TALL : 0),
      loud,
    );
    slap(shopTag, at, ENDING + 9);
    if (!shop.trim()) shopTag.node.visible(false);

    // The running line: the saving, over and over
    const unit = `${savingText(ad).toUpperCase()}   `;
    const step = widthOf(unit) * 92 * u;
    const enter = spring({ frame: at, fps: FPS, delay: SAVING, config: { damping: 20 } });
    ticker.visible(percent !== null && at >= SAVING);
    ticker.y(height * layout.ticker + (1 - enter) * height * 0.3);
    tickerBack.fill(ink);
    tickerText.set({
      text: unit.repeat(14),
      size: 92 * u,
      fill: ad.brand,
      x: -width * 0.75 - ((at * 7 * u) % step),
      y: -46 * u,
    });
  });
}
