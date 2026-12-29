import { fstatSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildEnvelope } from "./envelope.js";

const dir = mkdtempSync(join(tmpdir(), "smoove-envelope-files-"));
const wav = join(dir, "silence.wav");
const crash = vi.fn();

beforeAll(() => {
  // Ten minutes of 48 kHz mono, so that a decode takes far longer than an abort.
  const bytes = 600 * 48_000 * 2;
  const file = Buffer.alloc(44 + bytes);
  file.write("RIFF", 0);
  file.writeUInt32LE(36 + bytes, 4);
  file.write("WAVEfmt ", 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(48_000, 24);
  file.writeUInt32LE(96_000, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write("data", 36);
  file.writeUInt32LE(bytes, 40);
  writeFileSync(wav, file);
  process.on("unhandledRejection", crash);
});
afterAll(() => {
  process.off("unhandledRejection", crash);
  rmSync(dir, { recursive: true, force: true });
  expect(crash).not.toHaveBeenCalled();
});

/** How many handles this process has open on the sound. */
function handles(): number {
  const { dev, ino } = statSync(wav);
  return readdirSync("/dev/fd").filter((fd) => {
    try {
      const open = fstatSync(Number(fd));
      return open.dev === dev && open.ino === ino;
    } catch {
      return false; // The one that listed the folder.
    }
  }).length;
}

// Windows has no /dev/fd.
describe.skipIf(process.platform === "win32")("the file of an aborted envelope", () => {
  it.for([
    ["while it opens", 0],
    ["at different moments", 25],
  ] as const)("closes when the abort comes %s", async ([, moments]) => {
    const reason = new Error("not needed any more");
    for (let i = 0; i < 50; i++) {
      const abort = new AbortController();
      const envelope = buildEnvelope(wav, { signal: abort.signal });
      for (let turn = 0; turn < i && turn < moments; turn++) await new Promise(setImmediate);
      abort.abort(reason);
      await expect(envelope).rejects.toBe(reason);
    }
    // Long enough for a file that still opens to show up.
    await new Promise((resolve) => setTimeout(resolve, 200));
    // Shorter than the decode, so this also fails when the decode goes on.
    await vi.waitFor(() => expect(handles()).toBe(0), 500);
  });
});
