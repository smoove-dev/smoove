// Every kind of output, with every way a render can end. The old file must
// survive a failure, and no other file may change, ever.
import "./register.js";
import {
  chmodSync,
  closeSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { open, rename, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Composition } from "@smoove/core";
import { ALL_FORMATS, FilePathSource, Input } from "mediabunny";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type RenderOptions, renderComposition } from "./index.js";
import { loadServerMedia } from "./media-server.js";
import { makeComp } from "./test/media-fixtures.js";

vi.mock("node:fs/promises", async (importActual) => {
  const actual = await importActual<typeof import("node:fs/promises")>();
  return { ...actual, rename: vi.fn(actual.rename), stat: vi.fn(actual.stat) };
});
vi.mock("./media-server.js", async (importActual) => {
  const actual = await importActual<typeof import("./media-server.js")>();
  return { ...actual, loadServerMedia: vi.fn(actual.loadServerMedia) };
});

const posix = process.platform !== "win32";
const permissionsApply = posix && process.getuid?.() !== 0;
const cwd = process.cwd();

let dir: string;
let cleanup: (() => void)[];
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "smoove-kinds-")));
  cleanup = [];
  // Files with the names a wrong path would lead to.
  mkdirSync(join(dir, "real", "inner"), { recursive: true });
  for (const name of ["old.mp4", "bystander.mp4", "real/bystander.mp4", "real/old.mp4"]) {
    // Longer than any video here, so a leftover of it shows.
    writeFileSync(join(dir, name), `old ${name} `.repeat(20_000));
  }
});
afterEach(() => {
  for (const undo of cleanup) undo();
  vi.restoreAllMocks();
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

/** Everything in the folder: path to content, or to a link's target. */
function snapshot(folder = dir, prefix = ""): Record<string, string> {
  const all: Record<string, string> = {};
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    const info = lstatSync(path);
    if (info.isDirectory()) Object.assign(all, snapshot(path, `${prefix}${name}/`));
    else if (info.isSymbolicLink()) all[prefix + name] = `-> ${readlinkSync(path)}`;
    else all[prefix + name] = readFileSync(path, "latin1");
  }
  return all;
}

interface Kind {
  name: string;
  when?: boolean;
  /** Set it up. Returns the `output` option. */
  setup(): string | Promise<string>;
  /** Where the video goes, relative to the folder. None for a device. */
  file?: string;
  /** Written directly, so a failure while writing damages the old file, as it always did. */
  inPlace?: boolean;
}

const link = (target: string, name: string) => symlinkSync(target, join(dir, name));

const kinds: Kind[] = [
  { name: "a new file", setup: () => join(dir, "new.mp4"), file: "new.mp4" },
  { name: "an existing file", setup: () => join(dir, "old.mp4"), file: "old.mp4" },
  {
    name: "a relative path",
    setup: () => {
      process.chdir(join(dir, "real", "inner"));
      return "../old.mp4";
    },
    file: "real/old.mp4",
  },
  {
    name: "a link",
    when: posix,
    setup: () => {
      link("real/old.mp4", "link.mp4");
      return join(dir, "link.mp4");
    },
    file: "real/old.mp4",
  },
  {
    name: "a link to a missing file",
    when: posix,
    setup: () => {
      link("real/new.mp4", "link.mp4");
      return join(dir, "link.mp4");
    },
    file: "real/new.mp4",
  },
  {
    name: "two dots after a linked folder",
    when: posix,
    setup: () => {
      link("real/inner", "folder");
      return `${dir}/folder/../old.mp4`;
    },
    file: "real/old.mp4",
  },
  {
    name: "two dots after a linked folder, new file",
    when: posix,
    setup: () => {
      link("real/inner", "folder");
      return `${dir}/folder/../new.mp4`;
    },
    file: "real/new.mp4",
  },
  {
    name: "two dots after a linked folder, relative",
    when: posix,
    setup: () => {
      link("real/inner", "folder");
      process.chdir(dir);
      return "folder/../old.mp4";
    },
    file: "real/old.mp4",
  },
  {
    name: "a link to a missing file, with two dots after a linked folder",
    when: posix,
    setup: () => {
      link("real/inner", "folder");
      link("folder/../new.mp4", "link.mp4");
      return join(dir, "link.mp4");
    },
    file: "real/new.mp4",
  },
  {
    // What a single file mounted into a container does.
    name: "a file that can't be renamed over",
    setup: () => {
      const busy = Object.assign(new Error("EBUSY: rename"), { code: "EBUSY" });
      vi.mocked(rename).mockRejectedValue(busy);
      cleanup.push(() => vi.mocked(rename).mockReset());
      return join(dir, "old.mp4");
    },
    file: "old.mp4",
  },
  {
    name: "a file with a group that this user isn't in",
    when: permissionsApply,
    setup: async () => {
      const output = join(dir, "old.mp4");
      chmodSync(output, 0o640);
      const info = await stat(output);
      vi.mocked(stat).mockResolvedValueOnce(Object.assign(info, { gid: 54321 }));
      cleanup.push(() => vi.mocked(stat).mockReset());
      return output;
    },
    file: "old.mp4",
  },
  {
    name: "a file in a folder that isn't writable",
    when: permissionsApply,
    setup: () => {
      chmodSync(join(dir, "real"), 0o555);
      cleanup.push(() => chmodSync(join(dir, "real"), 0o755));
      return join(dir, "real", "old.mp4");
    },
    file: "real/old.mp4",
    inPlace: true,
  },
  {
    // What /dev/stdout is when it's redirected to a file.
    name: "an open file under /dev/fd",
    when: posix,
    setup: () => {
      const fd = openSync(join(dir, "old.mp4"), "r+");
      cleanup.push(() => closeSync(fd));
      return `/dev/fd/${fd}`;
    },
    file: "old.mp4",
    inPlace: process.platform === "darwin",
  },
  { name: "a device", when: posix, setup: () => "/dev/null" },
];

type Ending = (output: string) => Promise<unknown>;
const render = (output: string, opts: Partial<RenderOptions> = {}, comp = makeComp()) =>
  renderComposition(comp, { ...opts, output });

function abortAt(at: number): Ending {
  return (output) => {
    const ac = new AbortController();
    if (at === 0) ac.abort();
    const onProgress = ({ frame }: { frame: number }) => frame === at && ac.abort();
    return render(output, { signal: ac.signal, onProgress });
  };
}

function throwAt(at: number): Ending {
  return (output) =>
    render(output, {
      onProgress: ({ frame }) => {
        if (frame === at) throw new Error(`failed at ${at}`);
      },
    });
}

const failures: [name: string, end: Ending][] = [
  [
    "the composition isn't in rendering mode",
    (output) => {
      const comp = new Composition({
        id: "preview",
        width: 64,
        height: 48,
        fps: 30,
        durationInFrames: 5,
        mode: "preview",
      });
      return render(output, {}, comp);
    },
  ],
  [
    "the encoder doesn't load",
    (output) => {
      vi.mocked(loadServerMedia).mockRejectedValueOnce(new Error("no encoder"));
      return render(output);
    },
  ],
  [
    "the encoder rejects its options",
    (output) => render(output, { quality: { videoBitrate: -1, audioBitrate: 1 } }),
  ],
  ["a frame fails in the middle", throwAt(5)],
  ["the last frame fails", throwAt(15)],
  ["it's aborted before the start", abortAt(0)],
  ["it's aborted in the middle", abortAt(5)],
  ["it's aborted after the last frame", abortAt(15)],
];

/** Make every write to an open file fail, or store nothing. */
async function breakWrites(result: () => Promise<unknown>): Promise<void> {
  const probe = await open(join(dir, "bystander.mp4"));
  const proto = Object.getPrototypeOf(probe);
  await probe.close();
  vi.spyOn(proto, "write").mockImplementation(result);
}

describe.each(kinds.filter((kind) => kind.when !== false))("$name", (kind) => {
  it("holds the video after a successful render, and nothing else changed", async () => {
    const output = await kind.setup();
    const before = snapshot();
    await render(output);
    const after = snapshot();
    if (kind.file) {
      expect(after[kind.file]).not.toBe(before[kind.file]);
      const source = new FilePathSource(join(dir, kind.file));
      const input = new Input({ formats: ALL_FORMATS, source });
      expect((await input.getPrimaryVideoTrack())?.codec).toBe("avc");
      // A leftover of a longer old file would come after the video.
      expect(after[kind.file]?.includes("old ")).toBe(false);
      input.dispose();
      delete after[kind.file];
      delete before[kind.file];
    }
    expect(after).toEqual(before);
  });

  it.each(failures)("is as it was when %s", async (_, end) => {
    const output = await kind.setup();
    const before = snapshot();
    await expect(end(output)).rejects.toThrow();
    // Give a file that is still being opened the time to show up.
    await new Promise((done) => setTimeout(done, 5));
    expect(snapshot()).toEqual(before);
  });

  it.each([
    ["the disk is full", () => Promise.reject(new Error("ENOSPC"))],
    ["the disk stores nothing", () => Promise.resolve({ bytesWritten: 0 })],
  ])("changes no other file when %s", { timeout: 2000 }, async (_, result) => {
    const output = await kind.setup();
    const before = snapshot();
    await breakWrites(result);
    await expect(render(output)).rejects.toThrow();
    const after = snapshot();
    if (kind.inPlace && kind.file) {
      delete after[kind.file];
      delete before[kind.file];
    }
    expect(after).toEqual(before);
  });
});
