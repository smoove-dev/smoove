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
  // Loading decides, so a later call that asks for hardware gets the warning.
  hardware ??= false;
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

type Machine = { node: string; platform: string; arch: string; glibc: boolean };

function thisMachine(): Machine {
  const { platform, arch, versions } = process;
  return { node: versions.node, platform, arch, glibc: platform !== "linux" || hasGlibc() };
}

/** The likeliest reasons node-av didn't load on this machine. */
export function explain({ node, platform, arch, glibc }: Machine = thisMachine()): string {
  const [major = 0, minor = 0] = node.split(".").map(Number);
  const oldNode = major < 22 || (major === 22 && minor < 18);
  const needs = [
    oldNode && `Node 22.18 or newer (this is Node ${node})`,
    !glibc && "a Linux with glibc, such as Debian or Ubuntu (this one, maybe Alpine, has none)",
  ].filter(Boolean);
  if (needs.length === 0) {
    return `Check that it is installed for ${platform}-${arch}. It is an optional dependency, so an install that leaves those out skips it.`;
  }
  return `It needs ${needs.join(" and ")}. Reinstall your packages after you change that, because the install may have skipped it.`;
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
