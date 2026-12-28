import type { Composition } from "@smoove/core";
import { isVideoNode } from "@smoove/core";
import type Konva from "konva";
import { MediabunnyVideoSource } from "./video-source-mediabunny.js";

type ImageNode = { _kmCancelLoad(): void };

function hasImageLoad(node: Konva.Node): boolean {
  return typeof (node as Partial<ImageNode>)._kmCancelLoad === "function";
}

export function abortError(): Error {
  return new Error("[smoove] render aborted");
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

/**
 * End the requests of every video and image, also of one that isn't on screen.
 * Resolves once the videos have stopped, so that a new render doesn't join the
 * canceled work. An image loads again in the next render that shows it.
 */
export async function cancelMedia(comp: Composition): Promise<void> {
  for (const node of comp.find(hasImageLoad)) (node as unknown as ImageNode)._kmCancelLoad();
  const stopping: Promise<void>[] = [];
  for (const node of comp.find((n: Konva.Node) => isVideoNode(n))) {
    const { source } = node as unknown as { source?: unknown };
    if (source instanceof MediabunnyVideoSource) stopping.push(source.cancel(abortError()));
  }
  await Promise.all(stopping);
  // The video nodes handle that error in promise callbacks of their own.
  await new Promise((resolve) => setImmediate(resolve));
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
    await cancelMedia(comp);
    throw abortError();
  }
  let onAbort = () => {};
  const aborted = new Promise<void>((resolve) => {
    onAbort = () => resolve(cancelMedia(comp));
  });
  signal.addEventListener("abort", onAbort);
  try {
    await Promise.race([aborted, comp.renderFrame(frame)]);
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
  if (signal.aborted) {
    await aborted;
    throw abortError();
  }
}
