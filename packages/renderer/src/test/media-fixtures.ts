import { writeFileSync } from "node:fs";
import { Composition, Rect, Sequence } from "@smoove/core";
import type Konva from "konva";

export const FPS = 30;

/** A 48 kHz mono WAV of a 440 Hz tone. PCM, so nothing needs a codec to read it. */
export function writeWav(path: string, seconds: number): void {
  const n = Math.round(seconds * 48_000);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(48_000, 24);
  buf.writeUInt32LE(96_000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / 48_000) * 16_000), 44 + i * 2);
  }
  writeFileSync(path, buf);
}

/** A red 64x48 composition, with `node` on screen from frame `from`. */
export function makeComp(node?: Konva.Group | Konva.Shape, from = 0, frames = 15): Composition {
  const comp = new Composition({
    id: "t",
    width: 64,
    height: 48,
    fps: FPS,
    durationInFrames: frames,
  });
  const back = new Sequence({ from: 0, durationInFrames: frames });
  back.add(new Rect({ width: 64, height: 48, fill: "#ff0000" }));
  comp.add(back);
  if (node) {
    const seq = new Sequence({ from, durationInFrames: frames - from });
    seq.add(node);
    comp.add(seq);
  }
  return comp;
}
