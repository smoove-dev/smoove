import "./register.js";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { open, rename, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Audio, Video } from "@smoove/media";
import { ALL_FORMATS, FilePathSource, Input } from "mediabunny";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderComposition } from "./index.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

// The real functions, which a test can make fail or change.
vi.mock("node:fs/promises", async (importActual) => {
  const actual = await importActual<typeof import("node:fs/promises")>();
  return { ...actual, rename: vi.fn(actual.rename), stat: vi.fn(actual.stat) };
});

vi.mock("node:stream/promises", async (importActual) => {
  const actual = await importActual<typeof import("node:stream/promises")>();
  return { ...actual, pipeline: vi.fn(actual.pipeline) };
});

const posix = process.platform !== "win32";
/** Do file permissions stop this process? They don't stop root. */
const permissionsApply = posix && process.getuid?.() !== 0;

let dir: string;
let output: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "smoove-output-"));
  output = join(dir, "out.mp4");
  writeFileSync(output, "the old export");
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

function expectUntouched(): void {
  expect(readFileSync(output, "utf8")).toBe("the old export");
  expect(readdirSync(dir)).toEqual(["out.mp4"]);
}

function failRename(code: string): void {
  vi.mocked(rename).mockRejectedValueOnce(Object.assign(new Error(`${code}: rename`), { code }));
}

async function expectVideo(path: string): Promise<void> {
  const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(path) });
  expect((await input.getPrimaryVideoTrack())?.codec).toBe("avc");
  input.dispose();
}

it("keeps the old file when a video is missing", async () => {
  // @smoove/media logs the failure too.
  vi.spyOn(console, "error").mockImplementation(() => {});
  const video = new Video({ src: join(dir, "missing.mp4"), width: 64, height: 48 });
  await expect(renderComposition(makeComp(video, 5), { output })).rejects.toThrow(/missing\.mp4/);
  expectUntouched();
});

it("keeps the old file when the render is aborted partway", async () => {
  const ac = new AbortController();
  const render = renderComposition(makeComp(), {
    output,
    signal: ac.signal,
    onProgress: ({ frame }) => frame === 5 && ac.abort(),
  });
  await expect(render).rejects.toThrow(/render aborted/);
  expectUntouched();
});

it("keeps the old file when the render is aborted after the last frame", async () => {
  const ac = new AbortController();
  const render = renderComposition(makeComp(), {
    output,
    signal: ac.signal,
    onProgress: ({ frame, total }) => frame === total && ac.abort(),
  });
  await expect(render).rejects.toThrow(/render aborted/);
  expectUntouched();
});

it("keeps the old file when the encoder rejects its options", async () => {
  const quality = { videoBitrate: -1, audioBitrate: 128_000 };
  await expect(renderComposition(makeComp(), { output, quality })).rejects.toThrow();
  // Give a file that is still being opened the time to show up.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expectUntouched();
});

it("replaces the old file when the export succeeds, and keeps its permissions", async () => {
  chmodSync(output, 0o600);
  const wav = join(dir, "tone.wav");
  writeWav(wav, 1);
  const result = await renderComposition(makeComp(new Audio({ src: wav })), { output });
  expect(result.output).toBe(output);
  await expectVideo(output);
  expect(readdirSync(dir).sort()).toEqual(["out.mp4", "tone.wav"]);
  if (posix) expect(statSync(output).mode & 0o777).toBe(0o600);
});

it("writes a new file", async () => {
  const fresh = join(dir, "new.mp4");
  await renderComposition(makeComp(), { output: fresh });
  await expectVideo(fresh);
  expect(readdirSync(dir).sort()).toEqual(["new.mp4", "out.mp4"]);
});

it.runIf(posix)("writes through a symbolic link", async () => {
  const link = join(dir, "latest.mp4");
  symlinkSync("out.mp4", link);
  await renderComposition(makeComp(), { output: link });
  expect(lstatSync(link).isSymbolicLink()).toBe(true);
  await expectVideo(output);
  expect(readdirSync(dir).sort()).toEqual(["latest.mp4", "out.mp4"]);
});

it.runIf(posix)("writes straight to a device", async () => {
  await renderComposition(makeComp(), { output: "/dev/null" });
  expect(statSync("/dev/null").isCharacterDevice()).toBe(true);
});

it.runIf(posix)("creates the target of a link that points to no file yet", async () => {
  mkdirSync(join(dir, "exports"));
  const link = join(dir, "latest.mp4");
  symlinkSync("exports/new.mp4", link);
  await renderComposition(makeComp(), { output: link });
  expect(lstatSync(link).isSymbolicLink()).toBe(true);
  await expectVideo(join(dir, "exports", "new.mp4"));
  expect(readdirSync(join(dir, "exports"))).toEqual(["new.mp4"]);
});

it.runIf(posix)("rejects links that point at each other", async () => {
  const [a, b] = [join(dir, "a.mp4"), join(dir, "b.mp4")];
  symlinkSync(a, b);
  symlinkSync(b, a);
  await expect(renderComposition(makeComp(), { output: a })).rejects.toThrow(/ELOOP/);
  expect(lstatSync(a).isSymbolicLink()).toBe(true);
});

it("stores every byte when the disk takes only part of a write", async () => {
  const probe = await open(output);
  const proto = Object.getPrototypeOf(probe);
  await probe.close();
  const write = proto.write;
  let end = 0;
  vi.spyOn(proto, "write").mockImplementation(function (this: unknown, ...args: unknown[]) {
    const [data, offset, length, position] = args as [Uint8Array, number, number, number];
    end = Math.max(end, position + length);
    return write.call(this, data, offset, Math.min(length, 700), position);
  });
  await renderComposition(makeComp(), { output });
  expect(end).toBeGreaterThan(700);
  expect(statSync(output).size).toBe(end);
});

it("copies the video into place when the file can't be renamed over", async () => {
  // A single file mounted into a container.
  failRename("EBUSY");
  await renderComposition(makeComp(), { output });
  await expectVideo(output);
  expect(readdirSync(dir)).toEqual(["out.mp4"]);
});

it("keeps the finished video, and says where, when it can't be put in place", async () => {
  failRename("EIO");
  const err: Error = await renderComposition(makeComp(), { output }).then(
    () => expect.unreachable(),
    (e) => e,
  );
  expect(readFileSync(output, "utf8")).toBe("the old export");
  const [temp = ""] = readdirSync(dir).filter((name) => name !== basename(output));
  expect(err.message).toContain(join(dir, temp));
  expect(err.cause).toMatchObject({ code: "EIO" });
  await expectVideo(join(dir, temp));
});

it.runIf(permissionsApply)("writes a file in a folder that isn't writable", async () => {
  chmodSync(dir, 0o555);
  try {
    await renderComposition(makeComp(), { output });
    await expectVideo(output);
  } finally {
    chmodSync(dir, 0o755);
  }
});

it.runIf(permissionsApply)("doesn't replace a read-only file", async () => {
  chmodSync(output, 0o444);
  await expect(renderComposition(makeComp(), { output })).rejects.toThrow(/EACCES/);
  expectUntouched();
});

it("finds a relative path again after the working folder changed", async () => {
  const start = process.cwd();
  // Vitest runs files in worker processes, so this affects no other test.
  process.chdir(dir);
  try {
    await renderComposition(makeComp(), {
      output: "new.mp4",
      onProgress: ({ frame }) => frame === 5 && process.chdir(start),
    });
  } finally {
    process.chdir(start);
  }
  await expectVideo(join(dir, "new.mp4"));
  expect(readdirSync(dir).sort()).toEqual(["new.mp4", "out.mp4"]);
});

it.each([
  ["a folder", () => dir, /is a folder/],
  ["a missing folder", () => `${join(dir, "missing")}/`, /is a folder/],
  ["an empty path", () => "", /is a folder/],
  ["a name that is too long", () => join(dir, `${"a".repeat(300)}.mp4`), /ENAMETOOLONG|ENOENT/],
])("rejects %s before the first frame", async (_, path, message) => {
  const onProgress = vi.fn();
  await expect(renderComposition(makeComp(), { output: path(), onProgress })).rejects.toThrow(
    message,
  );
  expect(onProgress).not.toHaveBeenCalled();
  expectUntouched();
});

it.runIf(posix)("rejects a pipe before the first frame", async () => {
  const pipe = join(dir, "pipe");
  execFileSync("mkfifo", [pipe]);
  await expect(renderComposition(makeComp(), { output: pipe })).rejects.toThrow(/renderToStream/);
});

it("says that the old file may be damaged when the copy into place fails", async () => {
  failRename("EBUSY");
  // The copy is a stream, and only this write goes through one.
  vi.mocked(pipeline).mockRejectedValueOnce(new Error("ENOSPC"));
  await expect(renderComposition(makeComp(), { output })).rejects.toThrow(
    /may now hold only part of the video.*whole video is at ".+\.tmp"/,
  );
});

it.runIf(permissionsApply)(
  "doesn't call the old file damaged when it never got opened",
  async () => {
    const render = renderComposition(makeComp(), {
      output,
      onProgress: ({ frame }) => {
        if (frame !== 5) return;
        chmodSync(output, 0o444);
        chmodSync(dir, 0o555);
      },
    });
    const err: Error = await render.then(
      () => expect.unreachable(),
      (e) => e,
    );
    chmodSync(dir, 0o755);
    expect(readFileSync(output, "utf8")).toBe("the old export");
    expect(err.message).toMatch(
      /couldn't be moved to ".+out\.mp4"\. The whole video is at ".+\.tmp"/,
    );
    expect(err.message).not.toContain("only part");
  },
);

/** A group this user isn't in, on a file they own. With 640, the group has a right others don't. */
async function foreignGroup(mode = 0o640): Promise<void> {
  chmodSync(output, mode);
  const info = await stat(output);
  vi.mocked(stat).mockResolvedValueOnce(Object.assign(info, { gid: 54321 }));
}

it.runIf(permissionsApply)("writes into the old file when its group would be lost", async () => {
  await foreignGroup();
  const { ino } = statSync(output);
  await renderComposition(makeComp(), { output });
  // The same file, so it kept its group, owner and permissions.
  expect(statSync(output).ino).toBe(ino);
  await expectVideo(output);
  expect(readdirSync(dir)).toEqual(["out.mp4"]);
});

it.runIf(permissionsApply)(
  "moves the video when it can't be written into the old file",
  async () => {
    await foreignGroup();
    vi.mocked(pipeline).mockRejectedValueOnce(new Error("ENOSPC"));
    await renderComposition(makeComp(), { output });
    await expectVideo(output);
    expect(readdirSync(dir)).toEqual(["out.mp4"]);
  },
);

it.runIf(permissionsApply)(
  "says so when the old file is damaged and can't be replaced",
  async () => {
    await foreignGroup();
    vi.mocked(pipeline).mockRejectedValueOnce(new Error("ENOSPC"));
    failRename("EIO");
    await expect(renderComposition(makeComp(), { output })).rejects.toThrow(
      /may now hold only part of the video.*whole video is at ".+\.tmp".*ENOSPC.*EIO/,
    );
  },
);

it.runIf(permissionsApply).each([0o644, 0o600])(
  "replaces a file whose group has no rights of its own (mode %o)",
  async (mode) => {
    await foreignGroup(mode);
    const { ino } = statSync(output);
    await renderComposition(makeComp(), { output });
    expect(statSync(output).ino).not.toBe(ino);
    expect(statSync(output).mode & 0o777).toBe(mode);
    await expectVideo(output);
  },
);

/** The hidden file, while a render runs. */
function hiddenFile(): string {
  return join(dir, readdirSync(dir).find((name) => name.endsWith(".tmp")) ?? "missing");
}

it.runIf(permissionsApply)("keeps the old file when the finished video is gone", async () => {
  await foreignGroup();
  const render = renderComposition(makeComp(), {
    output,
    onProgress: ({ frame }) => frame === 5 && rmSync(hiddenFile()),
  });
  await expect(render).rejects.toThrow(/ENOENT/);
  expectUntouched();
});

it.runIf(permissionsApply)("doesn't write into a file that took the old one's place", async () => {
  await foreignGroup();
  const other = join(dir, "other.mp4");
  writeFileSync(other, "another file");
  await renderComposition(makeComp(), {
    output,
    onProgress: ({ frame }) => {
      if (frame !== 5) return;
      rmSync(output);
      symlinkSync(other, output);
    },
  });
  expect(readFileSync(other, "utf8")).toBe("another file");
  expect(lstatSync(output).isFile()).toBe(true);
  await expectVideo(output);
});

it.runIf(permissionsApply)("doesn't let another group read the hidden file", async () => {
  await foreignGroup();
  let mode = 0;
  await renderComposition(makeComp(), {
    output,
    onProgress: () => {
      mode = statSync(hiddenFile()).mode & 0o777;
    },
  });
  expect(mode).toBe(0o600);
  expect(statSync(output).mode & 0o777).toBe(0o640);
});

it("doesn't point to a finished video that is gone", async () => {
  const folder = join(dir, "exports");
  mkdirSync(folder);
  const render = renderComposition(makeComp(), {
    output: join(folder, "out.mp4"),
    onProgress: ({ frame }) => frame === 5 && rmSync(folder, { recursive: true }),
  });
  await expect(render).rejects.toThrow(/ENOENT/);
  await expect(render).rejects.not.toThrow(/video is at/);
});
