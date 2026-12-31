import { readPhotoDate } from "./photo-date";

const MAX_PHOTO_SIDE = 2160;
const MAX_AUDIO_BYTES = 30 * 1024 * 1024;
/** Exif data is at the start of the file. */
const EXIF_BYTES = 256 * 1024;
const METADATA_WAIT_MS = 10_000;

/** A file that can't be used. The message is shown to the visitor. */
export class FileProblem extends Error {}

const cannotOpen = () => new FileProblem("This browser can't open that photo. Try a JPEG or PNG.");
const cannotPlay = () => new FileProblem("This browser can't play that file. Try an MP3.");

/** Addresses made here that still hold a file in memory. */
const created = new Set<string>();

function addressOf(file: Blob): string {
  const url = URL.createObjectURL(file);
  created.add(url);
  return url;
}

function release(url: string): void {
  if (created.delete(url)) URL.revokeObjectURL(url);
}

/** Free every file prepared here, except those in use. */
export function releaseUnused(inUse: Set<string>): void {
  for (const url of [...created]) if (!inUse.has(url)) release(url);
}

/** The addresses of local files in a video's props, however deep. */
export function blobUrls(props: unknown): Set<string> {
  const found = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      if (value.startsWith("blob:")) found.add(value);
    } else if (typeof value === "object" && value !== null) {
      for (const item of Object.values(value)) walk(item);
    }
  };
  walk(props);
  return found;
}

/** Scale a size down until its long side is at most `max`. */
export function fitInside(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Open a photo, turn it upright, and make it small enough to animate. */
export async function preparePhoto(file: File): Promise<{ src: string; date: string | null }> {
  // Decoding applies the photo's own rotation.
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw cannotOpen();

  const canvas = document.createElement("canvas");
  Object.assign(canvas, fitInside(bitmap.width, bitmap.height, MAX_PHOTO_SIDE));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // A JPEG has no transparency, and would show black there.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  bitmap.close();
  const photo = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.9),
  );
  if (!ctx || !photo) throw cannotOpen();

  const date = readPhotoDate(await file.slice(0, EXIF_BYTES).arrayBuffer());
  return { src: addressOf(photo), date };
}

/** Check that a sound can be played here. */
export async function prepareAudio(file: File): Promise<{ src: string }> {
  if (file.size > MAX_AUDIO_BYTES) {
    throw new FileProblem("That file is too big. Use one up to 30 MB.");
  }
  const src = addressOf(file);
  const audio = document.createElement("audio");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(cannotPlay());
      timer = setTimeout(fail, METADATA_WAIT_MS);
      audio.addEventListener("loadedmetadata", () => resolve(), { once: true });
      audio.addEventListener("error", fail, { once: true });
      audio.preload = "metadata";
      audio.src = src;
    });
    return { src };
  } catch (error) {
    release(src);
    throw error;
  } finally {
    clearTimeout(timer);
    // Let go of the file.
    audio.removeAttribute("src");
    audio.load();
  }
}

/** Open many photos, oldest first when they all have a date. Skips files that don't open. */
export async function preparePhotos(files: File[]): Promise<string[]> {
  const photos: { src: string; date: string | null }[] = [];
  // One at a time: a phone can't hold many large photos in memory.
  for (const file of files) {
    const photo = await preparePhoto(file).catch(() => null);
    if (photo) photos.push(photo);
  }
  if (photos.length === 0) throw cannotOpen();
  if (photos.every(({ date }) => date !== null)) {
    photos.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  }
  return photos.map(({ src }) => src);
}
