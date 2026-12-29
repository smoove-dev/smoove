import "./register.js";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Composition, Flex, Image, Rect, Sequence } from "@smoove/core";
import { Canvas } from "skia-canvas";
import { afterAll, expect, it } from "vitest";
import { renderFrames, renderStill } from "./index.js";

const canvas = new Canvas(60, 40);
const ctx = canvas.getContext("2d");
ctx.fillStyle = "#ff0000";
ctx.fillRect(0, 0, 60, 40);
const png = canvas.toBufferSync("png");

/** Answers after 200 ms, long after the frame was laid out. */
const server = createServer((_req, res) => void setTimeout(() => res.end(png), 200));
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/a.png`;

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

/** A red image without a size, and a blue square beside it, from frame 8. */
function build(): Composition {
  const comp = new Composition({ id: "t", width: 100, height: 40, fps: 30, durationInFrames: 12 });
  const seq = new Sequence({ from: 8 });
  const row = new Flex({ width: 100, height: 40, flexDirection: "row" });
  row.add(new Image({ src: url }), new Rect({ width: 20, height: 20, fill: "#0000ff" }));
  seq.add(row);
  comp.add(seq);
  return comp;
}

const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];

it("draws an image that loads late beside its neighbour from its first frame", async () => {
  const frames: number[][][] = [];
  for await (const { data, width } of renderFrames(build(), { range: { from: 8, to: 9 } })) {
    const at = (x: number, y: number) => [...data.subarray((y * width + x) * 4).subarray(0, 4)];
    frames.push([at(10, 10), at(70, 10)]);
  }
  expect(frames).toEqual([
    [RED, BLUE],
    [RED, BLUE],
  ]);
});

it("renders the same still the first and the second time", async () => {
  const comp = build();
  const first = await renderStill(comp, { frame: 8 });
  const second = await renderStill(comp, { frame: 8 });
  expect(first.equals(second)).toBe(true);
});
