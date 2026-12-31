import { MediabunnyAudioSource } from "@smoove/media";

/** Opens a track the way the video does. Rejects when it can't be read or decoded here. */
export async function readTrack(src: string): Promise<void> {
  const source = new MediabunnyAudioSource();
  try {
    await source.load(src);
  } finally {
    source.destroy();
  }
}
