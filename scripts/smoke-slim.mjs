#!/usr/bin/env node
// Check that @smoove/renderer writes an MP4 in a slim Linux container with no
// GPU: pack it with its siblings, install the tarballs in node:<major>-slim (no
// lockfile, so dependency ranges resolve the way they do for a user), render a
// short clip, and decode it back.
//
//   node scripts/smoke-slim.mjs                     node 22 and 26, this machine's CPU
//   node scripts/smoke-slim.mjs --node 22 --platform linux/amd64
//   node scripts/smoke-slim.mjs --frames            Node 20 and Alpine
//
// --frames covers the images where node-av, which encodes, doesn't load: the
// install must succeed, frames must render, and an MP4 must fail by saying why.
//
// FFmpeg picks its encoder by CPU, so arm64 and x64 both need a run; CI does
// each on its own hardware. Needs built packages (`pnpm build`) and Docker.
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const { values } = parseArgs({
  options: {
    node: { type: "string", multiple: true, default: ["22", "26"] },
    platform: { type: "string" },
    frames: { type: "boolean", default: false },
  },
});

const FRAMES = 15;
const RENDER = `
import { Composition, Rect, Sequence } from "@smoove/core";
import { renderComposition, setupServerRendering } from "@smoove/renderer";
import { ALL_FORMATS, FilePathSource, Input, VideoSampleSink } from "mediabunny";

setupServerRendering();
const comp = new Composition({ id: "smoke", width: 320, height: 180, fps: 30, durationInFrames: ${FRAMES} });
const seq = new Sequence({ from: 0, durationInFrames: ${FRAMES} });
seq.add(new Rect({ width: 320, height: 180, fill: "#ff0000" }));
comp.add(seq);
await renderComposition(comp, { output: "out.mp4" });

const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource("out.mp4") });
const track = await input.getPrimaryVideoTrack();
let frames = 0;
let red = false;
for await (const sample of new VideoSampleSink(track).samples()) {
  const rgba = new Uint8Array(sample.allocationSize({ format: "RGBA" }));
  await sample.copyTo(rgba, { format: "RGBA" });
  const [r, g, b] = rgba.subarray((90 * 320 + 160) * 4);
  red = r > 200 && g < 60 && b < 60;
  sample.close();
  frames++;
}
if (track.codec !== "avc" || frames !== ${FRAMES} || !red) {
  throw new Error("bad mp4: codec " + track.codec + ", " + frames + " frames, red " + red);
}
console.log("ok: " + frames + " H.264 frames on " + process.arch + ", node " + process.version);
`;

const RENDER_FRAMES = `
import { Composition, Rect, Sequence } from "@smoove/core";
import { renderComposition, renderFrames, setupServerRendering } from "@smoove/renderer";

setupServerRendering();
const comp = new Composition({ id: "smoke", width: 320, height: 180, fps: 30, durationInFrames: ${FRAMES} });
const seq = new Sequence({ from: 0, durationInFrames: ${FRAMES} });
seq.add(new Rect({ width: 320, height: 180, fill: "#ff0000" }));
comp.add(seq);
let frames = 0;
for await (const { data } of renderFrames(comp)) {
  if (data[0] !== 255 || data[1] !== 0) throw new Error("frame " + frames + " isn't red");
  frames++;
}
if (frames !== ${FRAMES}) throw new Error(frames + " frames");
const error = await renderComposition(comp, { output: "out.mp4" }).then(() => null, (err) => err);
if (!/Node 22\\.18|glibc/.test(error?.message)) {
  throw new Error("encoding should say what node-av needs", { cause: error });
}
console.log("ok: " + frames + " frames on " + process.arch + ", node " + process.version + ". MP4: " + error.message.split("\\n")[0]);
`;

const run = promisify(execFile);
const tmp = mkdtempSync(join(tmpdir(), "smoove-slim-"));
const app = join(tmp, "app");
mkdirSync(app);

let failed = false;
try {
  const dependencies = { konva: "^10.0.0", mediabunny: "^1.49.0" };
  for (const name of ["core", "transitions", "renderer"]) {
    const cwd = fileURLToPath(new URL(`../packages/${name}`, import.meta.url));
    const out = execFileSync("pnpm", ["pack", "--json", "--pack-destination", app], { cwd });
    const { filename } = JSON.parse(out);
    dependencies[`@smoove/${name}`] = `file:${filename.split("/").pop()}`;
  }
  writeFileSync(
    join(app, "package.json"),
    JSON.stringify({ name: "smoke", private: true, type: "module", dependencies }),
  );
  writeFileSync(join(app, "render.mjs"), values.frames ? RENDER_FRAMES : RENDER);
  const images = values.frames
    ? ["node:20-slim", "node:20-alpine", "node:22-alpine"]
    : values.node.map((major) => `node:${major}-slim`);

  await Promise.all(
    images.map(async (image) => {
      const platform = values.platform ? ["--platform", values.platform] : [];
      // The app is mounted read-only and copied, so runs don't share an install.
      const script =
        "cp -r /app /work && cd /work && npm install --no-audit --no-fund --loglevel=error && node render.mjs";
      try {
        const { stdout } = await run(
          "docker",
          ["run", "--rm", ...platform, "-v", `${app}:/app:ro`, image, "sh", "-c", script],
          { maxBuffer: 1 << 26 },
        );
        console.log(`${image}: ${stdout.trim().split("\n").pop()}`);
      } catch (err) {
        failed = true;
        console.error(
          `${image}: failed (exit ${err.code})\n${err.stdout ?? ""}${err.stderr ?? err}`,
        );
      }
    }),
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
