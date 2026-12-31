import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  blobUrls,
  FileProblem,
  fitInside,
  prepareAudio,
  preparePhoto,
  preparePhotos,
  releaseUnused,
} from "./files";

const MB = 1024 * 1024;

/** Whether the browser can play the sound. */
let playable: boolean;
let opened: string[];
let revoked: string[];

beforeEach(() => {
  playable = true;
  opened = [];
  revoked = [];
  let count = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:test/${++count}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void revoked.push(url));

  class FakeAudio extends EventTarget {
    set src(url: string) {
      if (!url) return;
      opened.push(url);
      queueMicrotask(() => {
        this.dispatchEvent(new Event(playable ? "loadedmetadata" : "error"));
      });
    }
    removeAttribute() {}
    load() {}
  }
  const canvas = () => ({
    width: 0,
    height: 0,
    getContext: () => ({ fillRect() {}, drawImage() {} }),
    toBlob: (done: (blob: Blob) => void) => done(new Blob(["jpeg"])),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "audio" ? new FakeAudio() : canvas()),
  });
  vi.stubGlobal("createImageBitmap", async () => ({ width: 4000, height: 3000, close() {} }));
});

afterEach(() => {
  releaseUnused(new Set());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function trackFile(size = 1000): File {
  const file = new File(["track"], "track.mp3", { type: "audio/mpeg" });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("fitInside", () => {
  it("scales the long side down to the limit", () => {
    expect(fitInside(4320, 2160, 2160)).toEqual({ width: 2160, height: 1080 });
    expect(fitInside(3000, 6000, 2160)).toEqual({ width: 1080, height: 2160 });
  });

  it("leaves a small picture alone", () => {
    expect(fitInside(800, 600, 2160)).toEqual({ width: 800, height: 600 });
  });

  it("never gives a side of zero", () => {
    expect(fitInside(10_000, 1, 2160)).toEqual({ width: 2160, height: 1 });
  });
});

describe("blobUrls", () => {
  it("finds local files at any depth and ignores the rest", () => {
    const props = {
      name: "Ada",
      clip: "blob:x/1",
      photos: [{ src: "blob:x/2", date: null }, { src: "https://example.com/3.jpg" }],
    };
    expect(blobUrls(props)).toEqual(new Set(["blob:x/1", "blob:x/2"]));
  });
});

describe("releaseUnused", () => {
  it("frees only the files made here that are not in use", async () => {
    const a = await prepareAudio(trackFile());
    const b = await prepareAudio(trackFile());
    releaseUnused(new Set([b.src, "blob:somebody-else/1"]));
    expect(revoked).toEqual([a.src]);
    releaseUnused(new Set());
    expect(revoked).toEqual([a.src, b.src]);
  });
});

describe("prepareAudio", () => {
  it("gives the track an address", async () => {
    expect(await prepareAudio(trackFile())).toEqual({ src: opened[0] });
    expect(revoked).toEqual([]);
  });

  it("rejects a file over 30 MB without opening it", async () => {
    await expect(prepareAudio(trackFile(30 * MB + 1))).rejects.toThrow(
      new FileProblem("That file is too big. Use one up to 30 MB."),
    );
    expect(opened).toEqual([]);
    await expect(prepareAudio(trackFile(30 * MB))).resolves.toBeDefined();
  });

  it("rejects a file the browser can't play, and frees it", async () => {
    playable = false;
    await expect(prepareAudio(trackFile())).rejects.toThrow(
      new FileProblem("This browser can't play that file. Try an MP3."),
    );
    expect(revoked).toEqual(opened);
  });
});

describe("preparePhoto", () => {
  const photo = new File(["photo"], "photo.jpg", { type: "image/jpeg" });

  it("gives the photo an address", async () => {
    const { src, date } = await preparePhoto(photo);
    expect(src).toMatch(/^blob:/);
    expect(date).toBeNull();
  });

  it("explains a photo the browser can't open", async () => {
    vi.stubGlobal("createImageBitmap", () => Promise.reject(new Error("decode")));
    const error = await preparePhoto(photo).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FileProblem);
    expect((error as Error).message).toBe("This browser can't open that photo. Try a JPEG or PNG.");
  });
});

describe("preparePhotos", () => {
  const files = ["a", "bad", "b"].map((name) => new File([name], name, { type: "image/jpeg" }));
  const failOn = (names: string[]) =>
    vi.stubGlobal("createImageBitmap", async (file: File) => {
      if (names.includes(file.name)) throw new Error("decode");
      return { width: 40, height: 30, close() {} };
    });

  it("skips the photos that don't open", async () => {
    failOn(["bad"]);
    expect(await preparePhotos(files)).toHaveLength(2);
  });

  it("explains it when none of them opens", async () => {
    failOn(["a", "bad", "b"]);
    await expect(preparePhotos(files)).rejects.toBeInstanceOf(FileProblem);
  });
});
