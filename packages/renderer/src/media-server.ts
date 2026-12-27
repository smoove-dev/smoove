import type { SetupOptions } from "./types.js";

/** Whether hardware is on, once set up. */
let hardware: boolean | null = null;
let loading: Promise<void> | null = null;

/**
 * Record how to set up FFmpeg, without loading it. The first call decides.
 *
 * Hardware stays off unless asked for: the probe runs inside FFmpeg, and on x64
 * Linux without GPU drivers it segfaults, which nothing here could catch.
 */
export function configureServerMedia({
  hardwareAcceleration,
}: Pick<SetupOptions, "hardwareAcceleration"> = {}): void {
  if (hardware === null) {
    hardware = hardwareAcceleration ?? false;
  } else if (hardwareAcceleration !== undefined && hardwareAcceleration !== hardware) {
    console.warn(
      `[smoove] hardwareAcceleration: ${hardwareAcceleration} was ignored because server rendering is already set up. Pass it to the first setupServerRendering() call, and don't import "@smoove/renderer/register" before it.`,
    );
  }
}

/**
 * Load Mediabunny's server backend (node-av → FFmpeg C API), once. Everything
 * here that encodes or decodes awaits this first. Nothing else may import the
 * backend: node-av doesn't load on every machine that can draw frames.
 */
export function loadServerMedia(): Promise<void> {
  loading ??= import("@mediabunny/server").then(
    ({ registerMediabunnyServer }) => {
      // Mediabunny ignores every call after the first. `null` means no hardware;
      // leaving the option out means detect it.
      registerMediabunnyServer(hardware ? {} : { hardwareContext: null });
    },
    (cause: unknown) => {
      throw new Error(
        `[smoove] Encoding and decoding media needs the node-av package, which didn't load. ${explain()} Frames and stills that show no video still render without it. The original error: ${cause instanceof Error ? cause.message : String(cause)}`,
        { cause },
      );
    },
  );
  return loading;
}

/** The likeliest reason node-av didn't load on this machine. */
function explain(): string {
  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 18)) {
    return `It needs Node 22.18 or newer, and this is Node ${process.versions.node}.`;
  }
  if (process.platform === "linux" && !hasGlibc()) {
    return "It needs a Linux with glibc, such as Debian or Ubuntu, and this one (Alpine, for example) has none.";
  }
  return `Check that it is installed for ${process.platform}-${process.arch}. It is an optional dependency, so an install that leaves those out skips it.`;
}

function hasGlibc(): boolean {
  const { header } = process.report.getReport() as { header: { glibcVersionRuntime?: string } };
  return header.glibcVersionRuntime !== undefined;
}

/**
 * Plug FFmpeg into Mediabunny, so the `Input`/`Output`/sink/source classes that
 * run in the browser work in Node. Rendering does this by itself when it needs
 * to. Await it before you decode or encode with Mediabunny directly.
 */
export async function registerServerMedia(
  opts: Pick<SetupOptions, "hardwareAcceleration"> = {},
): Promise<void> {
  configureServerMedia(opts);
  await loadServerMedia();
}
