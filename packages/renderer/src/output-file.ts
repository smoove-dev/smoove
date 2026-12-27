import { randomUUID } from "node:crypto";
import { constants, createReadStream, createWriteStream, type Stats } from "node:fs";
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
import { dirname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";

/** An output file being written. End it with one `commit()` or `discard()`. */
export interface OutputFile {
  readonly handle: FileHandle;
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

/**
 * Open a temporary file next to `output`, to be renamed over it on `commit()`:
 * a failed export leaves an existing file alone, and nobody reads a half-written
 * one. Same directory, because a rename can't cross file systems.
 *
 * Where no file can be created, an existing `output` is written in place.
 */
export async function openOutputFile(output: string): Promise<OutputFile> {
  // Absolute, so it's still the same file if the working directory changes.
  const absolute = resolve(output);
  const existing = await stat(absolute).catch((err) => {
    if (hasCode(err, ["ENOENT"])) return null;
    throw err;
  });

  if (existing?.isDirectory() || output.endsWith("/") || output.endsWith(sep)) {
    throw new Error(`[smoove] can't write the video to "${output}": it is a folder, not a file.`);
  }
  if (existing?.isFIFO() || existing?.isSocket()) {
    throw new Error(
      `[smoove] can't write the video to "${output}": it is a pipe, and the encoder doesn't write in order. Use renderToStream() instead.`,
    );
  }
  // A device can't be replaced, only written to.
  if (existing && !existing.isFile()) return openInPlace(absolute);

  // Follow a symbolic link, so the rename replaces its target and not the link.
  const path = await followLinks(absolute);
  // A rename would replace a read-only file too.
  if (existing) await access(path, constants.W_OK);

  const temp = join(dirname(path), `.smoove-${randomUUID()}.tmp`);
  let handle: FileHandle;
  try {
    handle = await open(temp, "wx");
  } catch (err) {
    if (existing && hasCode(err, CANT_CREATE)) return openInPlace(path);
    throw err;
  }
  if (existing) await copyOwnership(handle, existing);

  return {
    handle,
    async commit() {
      try {
        await handle.close();
      } catch (err) {
        // The last bytes may be missing.
        await rm(temp, { force: true }).catch(() => {});
        throw err;
      }
      try {
        await replaceFile(temp, path);
      } catch (err) {
        throw new Error(
          `[smoove] the video is finished, but it couldn't be moved to "${path}". It is at "${temp}". The original error: ${err instanceof Error ? err.message : err}`,
          { cause: err },
        );
      }
    },
    async discard() {
      await handle.close().catch(() => {});
      await rm(temp, { force: true });
    },
  };
}

async function openInPlace(path: string): Promise<OutputFile> {
  const handle = await open(path, "w");
  return { handle, commit: () => handle.close(), discard: () => handle.close() };
}

/** The real path of a file that may not exist yet, also behind a symbolic link. */
async function followLinks(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (err) {
    if (!hasCode(err, ["ENOENT"])) throw err;
  }
  const target = await readlink(path).catch(() => null);
  if (target === null) return path;
  return followLinks(resolve(await realpath(dirname(path)), target));
}

/** Best effort: only root can give a file away, and not every file system has permissions. */
async function copyOwnership(handle: FileHandle, from: Stats): Promise<void> {
  await handle.chown(from.uid, from.gid).catch(() => {});
  await handle.chmod(from.mode & 0o777).catch(() => {});
}

/** Move `temp` over `path`. Copies where a rename isn't possible, as on a single mounted file. */
async function replaceFile(temp: string, path: string): Promise<void> {
  try {
    await rename(temp, path);
  } catch (err) {
    if (!hasCode(err, CANT_REPLACE)) throw err;
    // Not copyFile(), which also sets permissions and fails on a file of another user.
    await pipeline(createReadStream(temp), createWriteStream(path));
    await rm(temp, { force: true }).catch(() => {});
  }
}
