import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { Composition, Sequence } from "@smoove/core";
import { Video } from "@smoove/media";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { RenderRequest } from "../types.js";
import { createRenderQueue } from "./render-queue.js";

beforeAll(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterAll(() => void vi.restoreAllMocks());

function makeComp(id: string, src?: string): Composition {
  const comp = new Composition({ id, width: 64, height: 48, fps: 30, durationInFrames: 20 });
  if (src) {
    const seq = new Sequence({ from: 10, durationInFrames: 10 });
    seq.add(new Video({ src, width: 64, height: 48 }));
    comp.add(seq);
  }
  return comp;
}

const request = (id: string, kind: "still" | "video", frameNo = 0): RenderRequest => ({
  id,
  kind,
  comp: id,
  format: kind === "still" ? "png" : "mp4",
  quality: "standard",
  w: 64,
  h: 48,
  fps: 30,
  frames: 20,
  rangeLabel: "",
  sizeEst: 0,
  frameNo,
});

it("carries on after a job whose video can't load", async () => {
  // Like the studio, one instance per composition across jobs.
  const comps = new Map<string, Composition>();
  const queue = createRenderQueue({
    resolve: async ({ id }) => {
      const comp =
        comps.get(id) ??
        makeComp(id, id === "broken" ? join(import.meta.dirname, "gone.mp4") : undefined);
      comps.set(id, comp);
      return comp;
    },
  });
  const still = (id: string, frame: number) => queue.enqueue(request(id, "still", frame)).jobId;
  const jobs = [still("broken", 10), still("broken", 9), still("fine", 0)];
  const status = () => jobs.map((id) => queue.get(id)?.status);
  await vi.waitFor(() => expect(status()).toEqual(["error", "done", "done"]), { timeout: 4000 });
  expect(queue.get(jobs[0] as string)?.error).toContain("gone.mp4");
  for (const id of jobs) await queue.remove(id);
});

it.each([
  "still",
  "video",
] as const)("starts the next job when a %s is canceled whose media server is silent", async (kind) => {
  let open = 0;
  const server = createServer((_req, res) => {
    open++;
    res.once("close", () => open--);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const queue = createRenderQueue({
      resolve: async ({ id }) =>
        makeComp(id, id === "silent" ? `http://127.0.0.1:${port}/a.mp4` : undefined),
    });
    const stuck = queue.enqueue(request("silent", kind, 10)).jobId;
    const next = queue.enqueue(request("fine", "still")).jobId;
    await vi.waitFor(() => expect(open).toBe(1), { timeout: 3000 });
    expect(queue.get(next)?.status).toBe("queued");
    queue.cancel(stuck);
    await vi.waitFor(() => expect(queue.get(next)?.status).toBe("done"), { timeout: 3000 });
    expect(queue.get(stuck)?.status).toBe("canceled");
    await vi.waitFor(() => expect(open).toBe(0));
    for (const id of [stuck, next]) await queue.remove(id);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
