import { randomUUID } from "node:crypto";
import { constants, type Stats } from "node:fs";
import {
  access,
  type FileHandle,
  mkdir,
  open,
  readlink,
  realpath,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

/** Errors that mean "no file can be created here", though an existing one may be writable. */
const CANT_CREATE = ["EACCES", "EPERM", "EROFS"];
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
 * Store `data` at `output`, an absolute path, and create its folder if needed.
 * The data goes to a temporary file in the same folder, which replaces `output`
 * once it is complete: if `data` breaks off, an existing file stays as it was.
 *
 * Where no file can be created, an existing `output` is written in place.
 */
export async function saveFile(data: AsyncIterable<Uint8Array>, output: string): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  const existing = await stat(output).catch(nullIfMissing);
  // A device or a pipe can't be replaced, only written to. A folder fails here.
  if (existing && !existing.isFile()) return writeInto(output, data);

  // Follow a symbolic link, so its target is replaced and not the link.
  const path = await findFile(output);
  // A rename would replace a read-only file too.
  if (existing) await access(path, constants.W_OK);

  const temp = join(dirname(path), `.smoove-${randomUUID()}.tmp`);
  let handle: FileHandle;
  try {
    // Private until it has the owner of the file it replaces.
    handle = await open(temp, "wx+", existing ? 0o600 : 0o666);
  } catch (err) {
    if (existing && hasCode(err, CANT_CREATE)) return writeInto(path, data);
    const why = (err as NodeJS.ErrnoException).code ?? err;
    throw new Error(`Can't save to "${output}": no file can be created in its folder (${why}).`, {
      cause: err,
    });
  }

  try {
    const sameOwner = !existing || (await copyOwner(handle, existing));
    await writeAll(handle, data);
    // Some disks only report here that the last bytes weren't stored.
    await handle.sync();
    await moveInto(handle, temp, path, sameOwner);
  } catch (err) {
    if (!(err instanceof CopyError)) await rm(temp, { force: true }).catch(() => {});
    throw err;
  } finally {
    await handle.close().catch(() => {});
  }
}

/** Empty the file at `path` and write `data` to it. */
async function writeInto(path: string, data: AsyncIterable<Uint8Array>): Promise<void> {
  const handle = await open(path, "w");
  try {
    await writeAll(handle, data);
  } catch (err) {
    await handle.close().catch(() => {});
    throw err;
  }
  await handle.close();
}

async function writeAll(handle: FileHandle, data: AsyncIterable<Uint8Array>): Promise<void> {
  for await (const chunk of data) {
    // A disk that fills up can store part of a chunk, and only fail the next write.
    for (let done = 0; done < chunk.byteLength; ) {
      const { bytesWritten } = await handle.write(chunk, done);
      if (bytesWritten === 0) throw new Error("The disk stopped storing the video.");
      done += bytesWritten;
    }
  }
}

/** All bytes of an open file. A read stream would keep the handle from closing. */
async function* readAll(handle: FileHandle): AsyncGenerator<Uint8Array> {
  for (let position = 0; ; ) {
    const { bytesRead, buffer } = await handle.read(Buffer.alloc(65536), 0, 65536, position);
    if (bytesRead === 0) return;
    position += bytesRead;
    yield buffer.subarray(0, bytesRead);
  }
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
 * Keeps any `..`: the system follows links before going up, so after a linked
 * folder, `resolve()` leads to a different file. Windows goes up first.
 */
function toAbsolute(path: string, from: string): string {
  if (process.platform === "win32") return resolve(from, path);
  return isAbsolute(path) ? path : `${from}/${path}`;
}

/** Give the file the owner, group and permissions of `from`. False if it can't have that owner. */
async function copyOwner(handle: FileHandle, from: Stats): Promise<boolean> {
  const now = await handle.stat();
  if (now.uid !== from.uid || now.gid !== from.gid) {
    try {
      await handle.chown(from.uid, from.gid);
    } catch {
      return false;
    }
  }
  // Best effort: not every file system has permissions.
  await handle.chmod(from.mode & 0o777).catch(() => {});
  return true;
}

/** The finished file couldn't be copied into place, and is still at its temporary path. */
class CopyError extends Error {}

/**
 * Move `temp` over `path`. Copies where a rename isn't possible, as on a single
 * mounted file, or where it would change the owner of the file. The copy reads
 * from `handle`, so it is always the file that was downloaded.
 */
async function moveInto(
  handle: FileHandle,
  temp: string,
  path: string,
  canRename: boolean,
): Promise<void> {
  if (canRename) {
    try {
      return await rename(temp, path);
    } catch (err) {
      if (!hasCode(err, CANT_REPLACE)) throw err;
    }
  }
  try {
    await writeInto(path, readAll(handle));
  } catch (err) {
    throw new CopyError(
      `The render is finished, but it couldn't be copied to "${path}", which may now hold only part of it. The whole video is at "${temp}". The original error: ${err instanceof Error ? err.message : err}`,
      { cause: err },
    );
  }
  await rm(temp, { force: true }).catch(() => {});
}
