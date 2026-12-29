import type { Composition } from "@smoove/core";
import { isVideoNode } from "@smoove/core";
import type Konva from "konva";
import { MediabunnyVideoSource } from "./video-source-mediabunny.js";

type ImageNode = { _kmCancelLoad(): void; _kmRestartLoad(): void };

type Renders = {
  /** The renders that run now and weren't aborted. */
  wanted: Set<object>;
  /** Whether one was aborted since the media were last canceled. */
  aborted: boolean;
  /** Whether images were canceled and didn't start to load again yet. */
  canceled: boolean;
  /** Set while canceled videos stop. */
  stopping: Promise<void> | null;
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
 * its images and videos, also of one that isn't on screen. It does so in the moment
 * of the abort, so it can't end the ones of a later render, which starts them again.
 */
export function startRender(comp: Composition, signal?: AbortSignal): () => void {
  const renders: Renders = rendersOf.get(comp) ?? {
    wanted: new Set(),
    aborted: false,
    canceled: false,
    stopping: null,
  };
  rendersOf.set(comp, renders);
  const render = {};
  // The signal can outlive a `renderFrames` generator that was dropped halfway, and
  // must not keep its composition in memory.
  const weakComp = new WeakRef(comp);
  const end = () => {
    signal?.removeEventListener("abort", end);
    // An aborted render ends twice: at the abort, and once it has stopped.
    if (!renders.wanted.delete(render)) return;
    if (signal?.aborted) renders.aborted = true;
    if (!renders.aborted || renders.wanted.size > 0) return;
    renders.aborted = false;
    const comp = weakComp.deref();
    if (!comp) return;
    renders.canceled = true;
    for (const image of images(comp)) image._kmCancelLoad();
    const stopping = cancelVideos(comp).finally(() => {
      if (renders.stopping === stopping) renders.stopping = null;
    });
    renders.stopping = stopping;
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

/** Resolves once canceled videos have stopped, so a new render doesn't join that work. */
export async function videosStopped(comp: Composition): Promise<void> {
  await rendersOf.get(comp)?.stopping;
}

async function cancelVideos(comp: Composition): Promise<void> {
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
 * whatever it waits for. The composition can be rendered again after that. Call it
 * between {@link startRender} and its end, which cancels the media.
 */
export async function renderFrame(
  comp: Composition,
  frame: number,
  signal?: AbortSignal,
): Promise<void> {
  await videosStopped(comp);
  if (!signal) return comp.renderFrame(frame);
  if (signal.aborted) {
    await videosStopped(comp);
    throw abortError();
  }
  const { done, giveUp } = comp._kmStartFrame(frame);
  let onAbort = () => {};
  const aborted = new Promise<void>((resolve) => {
    onAbort = () => {
      // Otherwise the frames of other renders wait for the media of this one.
      giveUp();
      resolve();
    };
  });
  signal.addEventListener("abort", onAbort);
  // Drawing the frame can abort the render itself.
  if (signal.aborted) onAbort();
  try {
    await Promise.race([aborted, done]);
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
  if (signal.aborted) {
    await videosStopped(comp);
    throw abortError();
  }
}
