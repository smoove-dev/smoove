import { type FileHandle, open } from "node:fs/promises";
import { CustomPathedSource, CustomSource, InputDisposedError, type Source } from "mediabunny";

/** Closes the files of sources that nobody disposed. Node warns when it has to do that itself. */
const forgotten = new FinalizationRegistry<FileHandle>((file) => void file.close());

/**
 * What Mediabunny's `FilePathSource` does, but it always closes the file. That one
 * only knows its file once the file is open, so when it is disposed before that, the
 * file stays open until the garbage collector finds it.
 *
 * Also opens the other files of a playlist this way.
 */
export function localFileSource(path: string): Source {
  return new CustomPathedSource(path, (request) => openedOnRead(request.path));
}

function openedOnRead(path: string): Source {
  let opening: Promise<FileHandle> | null = null;
  let disposed = false;

  const openFile = async (): Promise<FileHandle> => {
    const file = await open(path, "r");
    if (!disposed) forgotten.register(source, file, source);
    return file;
  };
  const source = new CustomSource({
    getSize: async () => {
      // Nothing would close it any more.
      if (disposed) throw new InputDisposedError();
      opening ??= openFile();
      return (await (await opening).stat()).size;
    },
    read: async (start, end) => {
      // `getSize` always runs first.
      const file = await (opening as Promise<FileHandle>);
      const bytes = new Uint8Array(end - start);
      await file.read(bytes, 0, end - start, start);
      return bytes;
    },
    dispose: () => {
      disposed = true;
      forgotten.unregister(source);
      // One that didn't open has nothing to close, and its read has the error.
      opening?.then((file) => file.close()).catch(() => {});
    },
    prefetchProfile: "fileSystem",
  });
  return source;
}
