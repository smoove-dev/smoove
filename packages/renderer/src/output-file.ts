import { randomUUID } from "node:crypto";
import { constants, createReadStream, type Stats } from "node:fs";
import {
  access,
  type FileHandle,
  open,
  readlink,
  realpath,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";

/** An output file being written. End it with one `commit()` or `discard()`. */
export interface OutputFile {
  /** Store all of `data` at `position`. */
  write(data: Uint8Array, position: number): Promise<void>;
  /**
   * Put the finished file at the output path, replacing what was there. If that
   * fails, the finished file is kept and the error says where it is.
   */
  commit(): Promise<void>;
  /** Drop what was written. */
  discard(): Promise<void>;
}

/** Errors that mean "no file can be created here", though an existing one may be writable. */
const CANT_CREATE = ["EACCES", "EPERM", "EROFS", "ENOENT"];
/** Errors that mean "this file can't be renamed over", though it may be writable. */
const CANT_REPLACE = ["EBUSY", "EPERM", "EACCES", "EXDEV"];

function hasCode(err: unknown, codes: string[]): boolean {
  return codes.includes((err as NodeJS.ErrnoException)?.code ?? "");
}

function nullIfMissing(err: unknown): null {
  if (hasCode(err, ["ENOENT"])) return null;
  throw err;
}

/**
 * Open a temporary file next to `output`, to be renamed over it on `commit()`:
 * a failed export leaves an existing file alone, and nobody reads a half-written
 * one. Same directory, because a rename can't cross file systems.
 *
 * Where no file can be created, an existing `output` is written in place. Where a
 * rename isn't possible or would lose the group, the finished file is copied over.
 */
export async function openOutputFile(output: string): Promise<OutputFile> {
  const absolute = toAbsolute(output);
  const existing = await stat(absolute).catch(nullIfMissing);

  if (existing?.isDirectory() || output.endsWith("/") || output.endsWith(sep)) {
    throw new Error(`[smoove] can't write the video to "${output}": it is a folder, not a file.`);
  }
  if (existing?.isFIFO() || existing?.isSocket()) {
    throw new Error(
      `[smoove] can't write the video to "${output}": it is a pipe, and the encoder doesn't write in order. Use renderToStream() instead.`,
    );
  }
  // A device can't be replaced, only written to.
  if (existing && !existing.isFile()) return openInPlace(absolute, existing);

  // Follow a symbolic link, so the rename replaces its target and not the link.
  const path = await findFile(absolute);
  if (existing) {
    // The path of an open file, like /dev/stdout, can lead nowhere or to another file.
    const found = await stat(path).catch(nullIfMissing);
    if (found?.ino !== existing.ino || found.dev !== existing.dev) {
      return openInPlace(absolute, existing);
    }
    // A rename would replace a read-only file too.
    await access(path, constants.W_OK);
  }

  const temp = join(dirname(path), `.smoove-${randomUUID()}.tmp`);
  let handle: FileHandle;
  try {
    handle = await open(temp, "wx");
  } catch (err) {
    if (existing && hasCode(err, CANT_CREATE)) return openInPlace(absolute, existing);
    throw err;
  }
  const sameGroup = !existing || (await copyOwnership(handle, existing));

  return {
    write: (data, position) => writeAll(handle, data, position),
    async commit() {
      try {
        await handle.close();
      } catch (err) {
        // The last bytes may be missing.
        await rm(temp, { force: true }).catch(() => {});
        throw err;
      }
      await replaceFile(temp, path, sameGroup);
    },
    async discard() {
      await handle.close().catch(() => {});
      await rm(temp, { force: true });
    },
  };
}

/** Write to the existing file itself. It keeps its content until the first write. */
async function openInPlace(path: string, existing: Stats): Promise<OutputFile> {
  const handle = await open(path, constants.O_WRONLY);
  let emptied = !existing.isFile();
  return {
    async write(data, position) {
      if (!emptied) {
        emptied = true;
        await handle.truncate(0);
      }
      await writeAll(handle, data, position);
    },
    commit: () => handle.close(),
    discard: () => handle.close(),
  };
}

async function writeAll(handle: FileHandle, data: Uint8Array, position: number): Promise<void> {
  // A disk that fills up can store part of the data, and only fail the next write.
  let done = 0;
  while (done < data.byteLength) {
    const left = data.byteLength - done;
    const { bytesWritten } = await handle.write(data, done, left, position + done);
    if (bytesWritten === 0) throw new Error("[smoove] the disk stopped storing the video.");
    done += bytesWritten;
  }
}

/**
 * An absolute path, so it's still the same file if the working directory changes.
 * Keeps any `..`: the system follows links before going up, so after a linked
 * folder, `resolve()` and `join()` lead to a different file. Windows goes up first.
 */
function toAbsolute(path: string, from = process.cwd()): string {
  if (process.platform === "win32") return resolve(from, path);
  return isAbsolute(path) ? path : `${from}/${path}`;
}

/** The real path of a file that may not exist yet, also behind a symbolic link. */
async function findFile(path: string): Promise<string> {
  const real = await realpath(path).catch(nullIfMissing);
  if (real !== null) return real;
  const folder = await realpath(dirname(path));
  const file = join(folder, basename(path));
  const target = await readlink(file).catch(() => null);
  return target === null ? file : findFile(toAbsolute(target, folder));
}

/**
 * Best effort: not every file system has permissions, and only root can give a file
 * away. Returns whether the group is the same now.
 */
async function copyOwnership(handle: FileHandle, from: Stats): Promise<boolean> {
  // First, while the file is surely ours: a private file must stay private.
  await handle.chmod(from.mode & 0o777).catch(() => {});
  await handle
    .chown(from.uid, from.gid)
    // Another user's file. The group can still be kept by one of its members.
    .catch(() => handle.chown(-1, from.gid))
    .catch(() => {});
  const now = await handle.stat().catch(() => null);
  return !now || now.gid === from.gid;
}

/**
 * Move `temp` over `path`. Copies where a rename isn't possible, as on a single
 * mounted file, or where it would change the file's group, which can shut out a
 * program that reads the video through that group.
 */
async function replaceFile(temp: string, path: string, sameGroup: boolean): Promise<void> {
  let problem = `couldn't be moved to "${path}"`;
  const copy = async (flags: string | number): Promise<void> => {
    // Empties the file, but only if it can be opened.
    const file = await open(path, flags);
    problem = `couldn't be copied to "${path}", which may now hold only part of the video`;
    try {
      // Not copyFile(), which also sets permissions and fails on a file of another user.
      await pipeline(createReadStream(temp), file.createWriteStream());
    } finally {
      await file.close().catch(() => {});
    }
    await rm(temp, { force: true }).catch(() => {});
  };
  try {
    if (sameGroup) {
      await rename(temp, path).catch((err: unknown) => {
        if (!hasCode(err, CANT_REPLACE)) throw err;
        return copy("w");
      });
    } else {
      // Only into a file that is still there: a new one wouldn't have the group either.
      // A whole video in another group is better than part of one.
      await copy(constants.O_WRONLY | constants.O_TRUNC).catch(() => rename(temp, path));
    }
  } catch (err) {
    // The folder was removed: there is no finished video to point to.
    if (!(await stat(temp).catch(() => null))) throw err;
    throw new Error(
      `[smoove] the video is finished, but it ${problem}. The whole video is at "${temp}". The original error: ${err instanceof Error ? err.message : err}`,
      { cause: err },
    );
  }
}
