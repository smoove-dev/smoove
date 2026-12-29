import { fileURLToPath } from "node:url";
import Konva from "konva";
import { FontLibrary } from "skia-canvas";
import { describe, expect, it } from "vitest";
import * as core from "../index.js";
import { dump, playOrder, randomScene } from "../test/random-scene.js";
import { forgetLayout, layoutVersion } from "./flex/record.js";

/** `LAYOUT_FUZZ=2000` for a longer run, `LAYOUT_FUZZ_FROM` to start at another seed. */
const COUNT = Number(process.env.LAYOUT_FUZZ ?? 12);
const FROM = Number(process.env.LAYOUT_FUZZ_FROM ?? 1);

const LORA = fileURLToPath(new URL("../test/fixtures/lora-400-normal.woff2", import.meta.url));

/** What @smoove/renderer does for a font registered while a composition plays. */
function registerFont(family: string): void {
  FontLibrary.use(family, [LORA]);
  core.bumpFontVersion();
}

/** Lay `scene` out from scratch every time anything asks. */
function neverSkip(scene: ReturnType<typeof randomScene>): void {
  for (const node of scene.containers) {
    const compute = node._kmComputeLayout;
    node._kmComputeLayout = () => {
      forgetLayout(node);
      compute.call(node);
    };
  }
}

/** Make every Text wrap and measure again, wherever the scene put it. */
function forgetWraps(scene: ReturnType<typeof randomScene>): void {
  const texts = scene.seq.find((n: Konva.Node) => n instanceof core.Text);
  for (const text of texts as unknown as { _wrapped: null; _measured: Map<number, unknown> }[]) {
    text._wrapped = null;
    text._measured.clear();
  }
}

describe("skipping layout against always laying out", () => {
  // One test per few seeds, so none gets near a timeout on a slow machine.
  for (let first = FROM; first < FROM + COUNT; first += 3) {
    const seeds = [first, first + 1, first + 2];
    it(`gives the same nodes on every frame, seeds ${seeds.join(", ")}`, async () => {
      // A long run never lets go otherwise, and Vitest takes it for stuck.
      await new Promise((resolve) => setImmediate(resolve));
      for (const seed of seeds) compare(seed);
    }, 60_000);
  }

  it("really skipped some of those frames, and not all", () => {
    const { frames, ran } = compare(1);
    expect(ran).toBeLessThan(frames * 0.8);
    expect(ran).toBeGreaterThan(0);
  });

  /** Play one scene both ways: forward, a few seeks, then in reverse. */
  function compare(seed: number): { frames: number; ran: number } {
    let frames = 0;
    let ran = 0;
    // Fonts are shared, so none may come before both scenes are built.
    let built = false;
    const register = (family: string) => built && registerFont(family);
    const skipping = randomScene(core, Konva, seed, register);
    const always = randomScene(core, Konva, seed, register);
    built = true;
    neverSkip(always);
    for (const frame of playOrder(seed)) {
      const between = skipping.rand();
      always.rand();
      if (between < 0.2) {
        skipping.change(skipping.rand);
        always.change(always.rand);
      }
      const before = layoutVersion(skipping.roots[0]);
      skipping.comp.setFrame(frame);
      forgetWraps(always);
      always.comp.setFrame(frame);
      frames += 1;
      if (layoutVersion(skipping.roots[0]) !== before) ran += 1;
      const got = dump(skipping.seq);
      if (got !== dump(always.seq)) {
        const label = `seed ${seed}, frame ${frame}\n${skipping.log.slice(-6).join("\n")}`;
        expect(got, label).toBe(dump(always.seq));
      }
    }
    skipping.comp.destroy();
    always.comp.destroy();
    return { frames, ran };
  }
});
