import "./register.js";
import { fileURLToPath } from "node:url";
import { Block, Composition, Sequence, Text } from "@smoove/core";
import { FontLibrary } from "skia-canvas";
import { expect, it } from "vitest";
import { registerFonts, renderFrames, renderStill } from "./index.js";

const LORA = fileURLToPath(
  new URL("../../core/src/test/fixtures/lora-400-normal.woff2", import.meta.url),
);

function build(fontFamily: string) {
  const comp = new Composition({
    id: "fonts",
    width: 600,
    height: 100,
    fps: 30,
    durationInFrames: 10,
  });
  const seq = new Sequence();
  const block = new Block({});
  block.add(new Text({ text: "Hello wide world", fontSize: 36, fontFamily }));
  seq.add(block);
  comp.add(seq);
  return { comp, block };
}

/** A family name nothing has used yet: skia keeps a font for the whole process. */
let count = 0;
const newFamily = () => `RenderFont${++count}`;

/** The width a composition gets when its font was there from the start. */
function expected(): number {
  const family = newFamily();
  FontLibrary.use(family, [LORA]);
  return build(family).block.width();
}

it("measures text in the fonts a render call registers", async () => {
  const width = expected();

  const still = newFamily();
  const a = build(still);
  expect(a.block.width()).not.toBe(width);
  await renderStill(a.comp, { frame: 0, fonts: { [still]: [LORA] } });
  expect(a.block.width()).toBe(width);

  const frames = newFamily();
  const b = build(frames);
  const range = { from: 0, to: 0 };
  for await (const _ of renderFrames(b.comp, { range, fonts: { [frames]: [LORA] } })) {
    expect(b.block.width()).toBe(width);
  }
});

it("measures text in fonts registered after the composition was built", () => {
  const width = expected();
  for (const register of [
    (family: string) => registerFonts({ [family]: [LORA] }),
    (family: string) => void FontLibrary.use(family, [LORA]),
  ]) {
    const family = newFamily();
    const { comp, block } = build(family);
    comp.setFrame(1);
    register(family);
    comp.setFrame(2);
    expect(block.width()).toBe(width);
  }
});
