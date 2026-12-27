import { registerMediabunnyServer } from "@mediabunny/server";
import type { SetupOptions } from "./types.js";

/** Whether hardware is on, once registered. */
let registered: boolean | null = null;

/**
 * Register Mediabunny's server backend (node-av → FFmpeg C API) so the same
 * WebCodecs-based `Input`/`Output`/sink/source classes that run in the browser
 * work in Node. Idempotent — `setupServerRendering()` calls it for you.
 *
 * Hardware stays off unless asked for: the probe runs inside FFmpeg, and on x64
 * Linux without GPU drivers it segfaults, which nothing here could catch.
 */
export function registerServerMedia(opts: Pick<SetupOptions, "hardwareAcceleration"> = {}): void {
  const { hardwareAcceleration } = opts;
  if (registered !== null) {
    if (hardwareAcceleration !== undefined && hardwareAcceleration !== registered) {
      console.warn(
        `[smoove] hardwareAcceleration: ${hardwareAcceleration} was ignored because server rendering is already set up. Pass it to the first setupServerRendering() call, and don't import "@smoove/renderer/register" before it.`,
      );
    }
    return;
  }
  registered = hardwareAcceleration ?? false;
  // Mediabunny ignores every call after the first. `null` means no hardware;
  // leaving the option out means detect it.
  registerMediabunnyServer(registered ? {} : { hardwareContext: null });
}
