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
import { basename, dirname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";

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
    handle = await open(temp, "wx", existing ? 0o600 : 0o666);
  } catch (err) {
    if (existing && hasCode(err, CANT_CREATE)) return writeInto(path, data);
    throw err;
  }

  try {
    const sameOwner = !existing || (await copyOwner(handle, existing));
    await pipeline(data, handle.createWriteStream());
    await moveInto(temp, path, sameOwner);
  } catch (err) {
    await handle.close().catch(() => {});
    if (!(err instanceof CopyError)) await rm(temp, { force: true }).catch(() => {});
    throw err;
  }
}

/** Empty the file at `path` and write `data` to it. */
async function writeInto(path: string, data: AsyncIterable<Uint8Array>): Promise<void> {
  const handle = await open(path, "w");
  try {
    await pipeline(data, handle.createWriteStream());
  } finally {
    await handle.close().catch(() => {});
  }
}

/** The real path of a file that may not exist yet, also behind a symbolic link. */
async function findFile(path: string): Promise<string> {
  const real = await realpath(path).catch(nullIfMissing);
  if (real !== null) return real;
  const folder = await realpath(dirname(path));
  const file = join(folder, basename(path));
  const target = await readlink(file).catch(() => null);
  return target === null ? file : findFile(resolve(folder, target));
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
 * mounted file, or where it would change the owner of the file.
 */
async function moveInto(temp: string, path: string, canRename: boolean): Promise<void> {
  if (canRename) {
    try {
      return await rename(temp, path);
    } catch (err) {
      if (!hasCode(err, CANT_REPLACE)) throw err;
    }
  }
  try {
    // Opened first, so the old file stays whole if the new one can't be read.
    const source = await open(temp, "r");
    try {
      await writeInto(path, source.createReadStream());
    } finally {
      await source.close().catch(() => {});
    }
  } catch (err) {
    throw new CopyError(
      `The render is finished, but it couldn't be copied to "${path}", which may now hold only part of it. The whole video is at "${temp}". The original error: ${err instanceof Error ? err.message : err}`,
      { cause: err },
    );
  }
  await rm(temp, { force: true }).catch(() => {});
}
