/**
 * Frame time of layout-heavy scenes, headless and without drawing.
 *
 *   pnpm build && node packages/core/bench/layout.mjs [path/to/other/dist/index.js]
 *
 * Give it a second build to compare two versions of core. It runs in its own
 * process per scene and build, and prints the median and 95th percentile of
 * what `setFrame` costs.
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FRAMES, SCENES } from "./scenes.mjs";

const self = fileURLToPath(import.meta.url);
/** How long each scene warms up, and is then timed for, in ms. */
const WARMUP = 700;
const BUDGET = 1500;
async function run(entry, name) {
  await import("konva/skia-backend");
  const { default: Konva } = await import("konva");
  Konva.autoDrawEnabled = false;
  const core = await import(pathToFileURL(entry).href);
  const comp = new core.Composition({
    id: "bench",
    width: 1080,
    height: 1920,
    fps: 30,
    durationInFrames: FRAMES,
  });
  const seq = new core.Sequence();
  SCENES[name](core, seq);
  comp.add(seq);
  // Time the frame pass, not the paint.
  seq.batchDraw = () => seq;
  const times = [];
  const start = performance.now();
  for (let f = 1; ; f = (f % (FRAMES - 1)) + 1) {
    const t = performance.now();
    comp.setFrame(f);
    const end = performance.now();
    if (end - start > WARMUP) times.push(end - t);
    if (end - start > WARMUP + BUDGET) break;
  }
  times.sort((a, b) => a - b);
  const at = (q) => times[Math.floor(times.length * q)];
  console.log(JSON.stringify({ median: at(0.5), p95: at(0.95) }));
}

if (process.argv[2] === "--run") {
  await run(process.argv[3], process.argv[4]);
} else {
  const builds = [
    resolve(self, "../../dist/index.js"),
    ...process.argv.slice(2).map((p) => resolve(p)),
  ];
  for (const name of Object.keys(SCENES)) {
    for (const entry of builds) {
      const { median, p95 } = JSON.parse(
        execFileSync(process.execPath, [self, "--run", entry, name], { encoding: "utf8" }),
      );
      console.log(
        `${name}: median ${median.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms (build ${builds.indexOf(entry) + 1})`,
      );
    }
  }
}
