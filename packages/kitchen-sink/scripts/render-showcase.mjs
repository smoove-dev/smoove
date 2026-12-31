/**
 * Renders the videos of the docs site's /showcase pages: a still of every
 * template, and one MP4 of what each page opens with.
 *
 * Usage, from packages/kitchen-sink: node scripts/render-showcase.mjs [slug]
 */
import { statSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { smoove } from "@smoove/vite";
import { createServer } from "vite";

const SHOWCASE = new URL("../../docs/src/showcase/", import.meta.url).pathname;
const MOST_BYTES = 5 * 1024 * 1024;
const AUDIO_BITRATE = 128_000;
const STILL_WIDTH = 720;

/** The frame of every template that shows it best, with the data that suits it. */
const VIDEOS = {
  "sale-ad": {
    tape: ["lamp", 260],
    receipt: ["sneaker", 200],
    countdown: ["armchair", 260],
  },
  "year-in-photos": { shapes: ["corgi", 120], prints: ["family", 300], film: ["travel", 200] },
  "race-finisher": { route: ["maya", 330], board: ["aiko", 330], bib: ["sam", 330] },
  "new-release": { vinyl: ["golden", 300], windows: ["funky", 300], letters: ["happy", 300] },
  "weekly-report": { dots: ["coffee", 196], bars: ["bikes", 185], line: ["letter", 330] },
};

const only = process.argv[2];
if (only && !VIDEOS[only]) {
  console.error(`No video "${only}". There is: ${Object.keys(VIDEOS).join(", ")}`);
  process.exit(1);
}

const server = await createServer({
  configFile: false,
  root: new URL("..", import.meta.url).pathname,
  appType: "custom",
  server: { middlewareMode: true, hmr: false, ws: false },
  plugins: [smoove({ agent: false })],
  ssr: { external: ["skia-canvas", "gl", "mediabunny", "@mediabunny/server"] },
  logLevel: "warn",
});
// Before the compositions, so it's the same @smoove/core that they use.
const { renderComposition, renderStill } = await server.ssrLoadModule(
  "./scripts/render-showcase-bootstrap.ts",
);

let tooBig = false;
for (const [slug, stills] of Object.entries(VIDEOS)) {
  if (only && only !== slug) continue;
  const folder = join(SHOWCASE, slug);
  const { create, presets } = await server.ssrLoadModule(join(folder, "composition.ts"));

  await mkdir(join(folder, "stills"), { recursive: true });
  for (const [template, [id, frame]] of Object.entries(stills)) {
    const comp = create({ ...presets.find((preset) => preset.id === id).props, template });
    await comp.whenReady();
    // Sound starts to load with the first frame.
    await comp.renderFrame(0);
    const width = STILL_WIDTH;
    await renderStill(comp, {
      frame,
      output: join(folder, "stills", `${template}.jpg`),
      type: "jpeg",
      quality: 0.8,
      resolution: { width, height: Math.round((width * comp.height()) / comp.width()) },
    });
    comp.destroy();
  }

  const output = join(folder, "render.mp4");
  const comp = create(presets[0].props);
  const seconds = comp.durationInFrames.get() / comp.fps;
  await renderComposition(comp, {
    output,
    quality: {
      audioBitrate: AUDIO_BITRATE,
      videoBitrate: Math.min(
        2_500_000,
        Math.floor((MOST_BYTES * 8 * 0.9) / seconds) - AUDIO_BITRATE,
      ),
    },
  });
  comp.destroy();
  const { size } = statSync(output);
  console.log(`${slug}: ${(size / 1024 / 1024).toFixed(1)} MB`);
  if (size > MOST_BYTES) tooBig = true;
}

await server.close();
if (tooBig) console.error("An MP4 is over 5 MB. Lower its quality.");
process.exit(tooBig ? 1 : 0);
