import { randomUUID } from "node:crypto";
import { type FileHandle, open, realpath, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";

/** An output file being written. End it with one `commit()` or `discard()`. */
export interface OutputFile {
  readonly handle: FileHandle;
  /** Put the written file at the output path, replacing what was there. */
  commit(): Promise<void>;
  /** Drop what was written. The output path stays as it was. */
  discard(): Promise<void>;
}

/**
 * Open a temporary file next to `output`, to be renamed over it on `commit()`:
 * a failed export leaves an existing file alone, and nobody reads a half-written
 * one. Same directory, because a rename can't cross file systems.
 */
export async function openOutputFile(output: string): Promise<OutputFile> {
  const existing = await stat(output).catch(() => null);

  // A device or a pipe can't be replaced, only written to.
  if (existing && !existing.isFile()) {
    const handle = await open(output, "w");
    return { handle, commit: () => handle.close(), discard: () => handle.close() };
  }

  // Follow a symbolic link, so the rename replaces its target and not the link.
  const path = existing ? await realpath(output) : output;
  const temp = join(dirname(path), `.smoove-${randomUUID()}.tmp`);
  const handle = await open(temp, "wx");
  // Best effort: not every file system has permissions.
  if (existing) await handle.chmod(existing.mode).catch(() => {});

  return {
    handle,
    async commit() {
      await handle.close();
      await rename(temp, path);
    },
    async discard() {
      // Already closed when it's the rename that failed.
      await handle.close().catch(() => {});
      await rm(temp, { force: true });
    },
  };
}
