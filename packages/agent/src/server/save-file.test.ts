import {
  chmodSync,
  chownSync,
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
import { open, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { saveFile } from "./save-file.js";

// The real function, which a test can make fail.
vi.mock("node:fs/promises", async (importActual) => {
  const actual = await importActual<typeof import("node:fs/promises")>();
  return { ...actual, rename: vi.fn(actual.rename) };
});

const posix = process.platform !== "win32";
/** Do file permissions stop this process? They don't stop root. */
const permissionsApply = posix && process.getuid?.() !== 0;

let dir: string;
let path: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "smoove-save-"));
  path = join(dir, "out.mp4");
  writeFileSync(path, "the old video");
});
afterEach(() => {
  vi.restoreAllMocks();
  chmodSync(dir, 0o755);
  rmSync(dir, { recursive: true, force: true });
});

async function* video() {
  yield Buffer.from("the new ");
  yield Buffer.from("video");
}

async function* brokenVideo() {
  yield Buffer.from("the new ");
  throw new Error("cut");
}

function failRename(code: string): void {
  vi.mocked(rename).mockRejectedValueOnce(Object.assign(new Error(`${code}: rename`), { code }));
}

function expectSaved(files = ["out.mp4"]): void {
  expect(readFileSync(path, "utf8")).toBe("the new video");
  expect(readdirSync(dir).sort()).toEqual(files);
}

function expectUntouched(): void {
  expect(readFileSync(path, "utf8")).toBe("the old video");
  expect(readdirSync(dir)).toEqual(["out.mp4"]);
}

it("creates a missing folder and file", async () => {
  const fresh = join(dir, "a", "b", "new.mp4");
  await saveFile(video(), fresh);
  expect(readFileSync(fresh, "utf8")).toBe("the new video");
  expect(readdirSync(dirname(fresh))).toEqual(["new.mp4"]);
});

it("leaves no file when a new one breaks off", async () => {
  const fresh = join(dir, "a", "new.mp4");
  await expect(saveFile(brokenVideo(), fresh)).rejects.toThrow("cut");
  expect(readdirSync(dirname(fresh))).toEqual([]);
});

it.runIf(posix)("keeps the permissions of the old file", async () => {
  for (const mode of [0o600, 0o664]) {
    chmodSync(path, mode);
    await saveFile(video(), path);
    expect(statSync(path).mode & 0o777).toBe(mode);
  }
  expectSaved();
});

it.runIf(posix)("replaces the target of a symbolic link, not the link", async () => {
  const link = join(dir, "latest.mp4");
  symlinkSync("out.mp4", link);
  await saveFile(video(), link);
  expect(lstatSync(link).isSymbolicLink()).toBe(true);
  expectSaved(["latest.mp4", "out.mp4"]);
});

it.runIf(posix)("creates the target of a link that points to no file yet", async () => {
  mkdirSync(join(dir, "exports"));
  const link = join(dir, "latest.mp4");
  symlinkSync("exports/new.mp4", link);
  await saveFile(video(), link);
  expect(lstatSync(link).isSymbolicLink()).toBe(true);
  expect(readFileSync(link, "utf8")).toBe("the new video");
  expect(readdirSync(join(dir, "exports"))).toEqual(["new.mp4"]);
});

it.runIf(posix)("writes straight to a device", async () => {
  const link = join(dir, "null.mp4");
  symlinkSync("/dev/null", link);
  await saveFile(video(), link);
  expect(statSync(link).isCharacterDevice()).toBe(true);
  expect(readdirSync(dir).sort()).toEqual(["null.mp4", "out.mp4"]);
});

it("rejects a folder", async () => {
  mkdirSync(join(dir, "folder"));
  await expect(saveFile(video(), join(dir, "folder"))).rejects.toThrow(/EISDIR|EPERM|EACCES/);
  expect(readdirSync(dir).sort()).toEqual(["folder", "out.mp4"]);
});

it.runIf(permissionsApply)("doesn't replace a read-only file", async () => {
  chmodSync(path, 0o444);
  await expect(saveFile(video(), path)).rejects.toThrow(/EACCES/);
  expectUntouched();
});

it.runIf(permissionsApply)("writes into the old file when its folder is read-only", async () => {
  chmodSync(dir, 0o555);
  await saveFile(video(), path);
  expectSaved();
});

it("copies the video over a file that can't be replaced", async () => {
  failRename("EBUSY");
  await saveFile(video(), path);
  expectSaved();
});

/** Another group of this process than the one its new files get in `dir`. */
function otherGroup(): number | undefined {
  const { gid } = statSync(path);
  return process.getgroups?.().find((g) => g !== gid);
}

/** Make the next `chown` fail, as on a file of another user. */
async function failChown() {
  const handle = await open(path, "r");
  const chown = vi
    .spyOn(Object.getPrototypeOf(handle), "chown")
    .mockRejectedValueOnce(Object.assign(new Error("EPERM: chown"), { code: "EPERM" }));
  await handle.close();
  return chown;
}

it.runIf(posix)("keeps the file itself when its owner can't be copied", async (ctx) => {
  const group = otherGroup();
  if (group === undefined) return ctx.skip();
  chownSync(path, -1, group);
  const { ino } = statSync(path);
  const chown = await failChown();
  await saveFile(video(), path);
  expect(chown).toHaveBeenCalledOnce();
  expect(statSync(path)).toMatchObject({ ino, gid: group });
  expectSaved();
});

it.runIf(posix)("copies the file that was downloaded", async (ctx) => {
  const group = otherGroup();
  if (group === undefined) return ctx.skip();
  chownSync(path, -1, group);
  await failChown();
  const secret = join(dir, "secret.txt");
  writeFileSync(secret, "private");
  async function* swapped() {
    yield Buffer.from("the new ");
    const temp = join(dir, readdirSync(dir).find((f) => f.endsWith(".tmp")) as string);
    rmSync(temp);
    symlinkSync(secret, temp);
    yield Buffer.from("video");
  }
  await saveFile(swapped(), path);
  expectSaved(["out.mp4", "secret.txt"]);
});

it.runIf(posix)("follows links before going up a folder", async () => {
  // out.mp4 is next to the link, but "sub/.." is the folder above real/deep.
  mkdirSync(join(dir, "real", "deep"), { recursive: true });
  symlinkSync("real/deep", join(dir, "sub"));
  const link = join(dir, "latest.mp4");
  symlinkSync("sub/../out.mp4", link);
  await saveFile(video(), link);
  expect(readFileSync(path, "utf8")).toBe("the old video");
  expect(readFileSync(join(dir, "real", "out.mp4"), "utf8")).toBe("the new video");
});

it.runIf(permissionsApply)("names the output when no file can be created", async () => {
  const fresh = join(dir, "new.mp4");
  chmodSync(dir, 0o555);
  const err = await saveFile(video(), fresh).catch((e: Error) => e);
  expect(String(err)).toContain(`"${fresh}"`);
  expect(String(err)).toContain("EACCES");
  expect(String(err)).not.toContain(".tmp");
});

it("removes the temporary file when the move fails", async () => {
  failRename("EIO");
  await expect(saveFile(video(), path)).rejects.toThrow("EIO");
  expectUntouched();
});

it.runIf(permissionsApply)("keeps the finished video when it can't be copied either", async () => {
  vi.mocked(rename).mockImplementationOnce(async () => {
    chmodSync(path, 0o444);
    throw Object.assign(new Error("EBUSY: rename"), { code: "EBUSY" });
  });
  const err = await saveFile(video(), path).catch((e: Error) => e);
  const temp = /The whole video is at "(.+?)"/.exec(String(err))?.[1] ?? "";
  expect(readFileSync(temp, "utf8")).toBe("the new video");
  expect(readFileSync(path, "utf8")).toBe("the old video");
});
