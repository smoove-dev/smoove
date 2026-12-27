import "./register.js";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Composition, Rect, Sequence } from "@smoove/core";
import { afterAll, describe, expect, it } from "vitest";
import { renderComposition } from "./render.js";
import { loadNodeAv, preferX264 } from "./software-h264.js";

const dir = mkdtempSync(join(tmpdir(), "smoove-h264-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/**
 * FFmpeg's default H.264 encoder on arm64 Linux is Rockchip's `h264_rkmpp`,
 * which can't open without that chip. Other machines default to libx264, so
 * stand in for arm64 with a default that finds no H.264 encoder at all: the
 * render then works only if the lookup was replaced in the copy of node-av
 * that @mediabunny/server uses.
 */
describe("H.264 on a machine whose default encoder is unusable", () => {
  it("encodes with libx264, and leaves other codecs alone", async () => {
    const { AV_CODEC_ID_H264, AV_CODEC_ID_VP9, Codec } = await loadNodeAv();
    const original = Codec.findEncoder;
    Codec.findEncoder = (id) => (id === AV_CODEC_ID_H264 ? null : original.call(Codec, id));

    const comp = new Composition({
      id: "h264",
      width: 64,
      height: 48,
      fps: 30,
      durationInFrames: 3,
    });
    const seq = new Sequence({ from: 0, durationInFrames: 3 });
    seq.add(new Rect({ width: 64, height: 48, fill: "red" }));
    comp.add(seq);
    const output = join(dir, "out.mp4");
    await renderComposition(comp, { output });

    expect(statSync(output).size).toBeGreaterThan(0);
    expect(Codec.findEncoder(AV_CODEC_ID_H264)?.name).toBe("libx264");
    expect(Codec.findEncoder(AV_CODEC_ID_VP9)?.name).toBe("libvpx-vp9");
  });

  it("wraps the lookup once", async () => {
    const { Codec } = await loadNodeAv();
    await preferX264();
    const wrapped = Codec.findEncoder;
    await preferX264();
    expect(Codec.findEncoder).toBe(wrapped);
  });
});
