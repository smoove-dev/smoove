import Konva from "konva";
import { describe, expect, it } from "vitest";
import * as core from "../index.js";
import { dump, playOrder, randomScene } from "../test/random-scene.js";
import { forgetLayout, layoutVersion } from "./flex/record.js";

/** `LAYOUT_FUZZ=2000` for a longer run, `LAYOUT_FUZZ_FROM` to start at another seed. */
const COUNT = Number(process.env.LAYOUT_FUZZ ?? 12);
const FROM = Number(process.env.LAYOUT_FUZZ_FROM ?? 1);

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

describe("skipping layout against always laying out", () => {
  let frames = 0;
  let ran = 0;

  // One test per few seeds, so none gets near a timeout on a slow machine.
  for (let first = FROM; first < FROM + COUNT; first += 3) {
    const seeds = [first, first + 1, first + 2];
    it(`gives the same nodes on every frame, seeds ${seeds.join(", ")}`, () => {
      for (const seed of seeds) compare(seed);
    }, 60_000);
  }

  it("really skipped some of those frames, and not all", () => {
    expect(ran).toBeLessThan(frames * 0.8);
    expect(ran).toBeGreaterThan(0);
  });

  /** Play one scene both ways: forward, a few seeks, then in reverse. */
  function compare(seed: number): void {
    const skipping = randomScene(core, Konva, seed);
    const always = randomScene(core, Konva, seed);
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
  }
});
