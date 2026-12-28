import type { Composition } from "@smoove/core";
import { isVideoNode } from "@smoove/core";
import type Konva from "konva";
import { MediabunnyVideoSource } from "./video-source-mediabunny.js";

export function abortError(): Error {
  return new Error("[smoove] render aborted");
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

/** End the requests of every video, also of one that isn't on screen. */
export function cancelMedia(comp: Composition): void {
  for (const node of comp.find((n: Konva.Node) => isVideoNode(n))) {
    const { source } = node as unknown as { source?: unknown };
    if (source instanceof MediabunnyVideoSource) source.cancel(abortError());
  }
}

/**
 * Draw a frame. When the render is aborted, don't wait for the frame any longer,
 * whatever it waits for. The composition can be rendered again after that.
 */
export async function renderFrame(
  comp: Composition,
  frame: number,
  signal?: AbortSignal,
): Promise<void> {
  if (!signal) return comp.renderFrame(frame);
  if (signal.aborted) {
    cancelMedia(comp);
    throw abortError();
  }
  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => {
      reject(abortError());
      cancelMedia(comp);
    };
  });
  signal.addEventListener("abort", onAbort);
  try {
    await Promise.race([aborted, comp.renderFrame(frame)]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}
