import type { Composition } from "@smoove/core";
import { isVideoNode } from "@smoove/core";
import type Konva from "konva";
import { MediabunnyVideoSource } from "./video-source-mediabunny.js";

type ImageNode = { _kmCancelLoad(): void; _kmRestartLoad(): void };

type Renders = {
  /** The renders that run now and weren't aborted. */
  wanted: Set<object>;
  /** Whether one was aborted since the images were last canceled. */
  aborted: boolean;
  /** Whether images were canceled and didn't start to load again yet. */
  canceled: boolean;
};

const rendersOf = new WeakMap<Composition, Renders>();

function hasImageLoad(node: Konva.Node): boolean {
  return typeof (node as Partial<ImageNode>)._kmCancelLoad === "function";
}

export function abortError(): Error {
  return new Error("[smoove] render aborted");
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function images(comp: Composition): ImageNode[] {
  return comp.find(hasImageLoad) as unknown as ImageNode[];
}

/**
 * Call when a render starts, and call the result when it ends. Once a render was
 * aborted and no other render of the composition is left, this ends the requests of
 * its images, also of one that isn't on screen. It does so in the moment of the
 * abort, so it can't end the ones of a later render, which starts them again.
 */
export function startRender(comp: Composition, signal?: AbortSignal): () => void {
  const renders = rendersOf.get(comp) ?? { wanted: new Set(), aborted: false, canceled: false };
  rendersOf.set(comp, renders);
  const render = {};
  const end = () => {
    signal?.removeEventListener("abort", end);
    // An aborted render ends twice: at the abort, and once it has stopped.
    if (!renders.wanted.delete(render)) return;
    if (signal?.aborted) renders.aborted = true;
    if (!renders.aborted || renders.wanted.size > 0) return;
    renders.aborted = false;
    renders.canceled = true;
    for (const image of images(comp)) image._kmCancelLoad();
  };
  renders.wanted.add(render);
  if (signal?.aborted) {
    end();
    return end;
  }
  signal?.addEventListener("abort", end);
  if (renders.canceled) {
    renders.canceled = false;
    for (const image of images(comp)) {
      try {
        image._kmRestartLoad();
      } catch {
        // A custom loader can throw. The first frame that shows the image reports it.
      }
    }
  }
  return end;
}

/**
 * End the requests of every video, also of one that isn't on screen. Resolves once
 * they have stopped, so that a new render doesn't join the canceled work.
 */
export async function cancelVideos(comp: Composition): Promise<void> {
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
    await cancelVideos(comp);
    throw abortError();
  }
  let onAbort = () => {};
  const aborted = new Promise<void>((resolve) => {
    onAbort = () => resolve(cancelVideos(comp));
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
