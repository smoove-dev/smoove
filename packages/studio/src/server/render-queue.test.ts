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
  const still = (id: string, frame: number) =>
    queue.enqueue({
      id,
      kind: "still",
      comp: id,
      format: "png",
      quality: "standard",
      w: 64,
      h: 48,
      fps: 30,
      frames: 20,
      rangeLabel: "",
      sizeEst: 0,
      frameNo: frame,
    } satisfies RenderRequest).jobId;
  const jobs = [still("broken", 10), still("broken", 9), still("fine", 0)];
  const status = () => jobs.map((id) => queue.get(id)?.status);
  await vi.waitFor(() => expect(status()).toEqual(["error", "done", "done"]), { timeout: 4000 });
  expect(queue.get(jobs[0] as string)?.error).toContain("gone.mp4");
  for (const id of jobs) await queue.remove(id);
});
