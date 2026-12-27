import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

type AvCodec = { readonly name: string | null };

/** The part of node-av used here. It is @mediabunny/server's dependency, not ours. */
interface NodeAv {
  AV_CODEC_ID_H264: number;
  AV_CODEC_ID_VP9: number;
  Codec: {
    findEncoder(id: number): AvCodec | null;
    findEncoderByName(name: string): AvCodec | null;
  };
}

/**
 * The copy of node-av that @mediabunny/server loads. Resolved from that package
 * instead of declared as a dependency, because a second copy at another version
 * would leave the one that encodes untouched.
 */
export function loadNodeAv(): Promise<NodeAv> {
  const server = createRequire(import.meta.url).resolve("@mediabunny/server");
  const nodeAv = createRequire(server).resolve("node-av");
  return import(/* @vite-ignore */ pathToFileURL(nodeAv).href);
}

let applied: Promise<void> | null = null;

/**
 * Make libx264 the software H.264 encoder.
 *
 * @mediabunny/server takes whatever FFmpeg lists first for the codec. node-av
 * is built on Jellyfin's FFmpeg, whose arm64 Linux build lists `h264_rkmpp`
 * ahead of libx264, and that only works on a Rockchip chip. The server has no
 * option to name an encoder, so this wraps the lookup it calls. A hardware
 * encoder it detected is chosen before that lookup and is not affected.
 *
 * Remove once @mediabunny/server picks a software encoder itself.
 */
export function preferX264(): Promise<void> {
  applied ??= loadNodeAv().then(
    ({ AV_CODEC_ID_H264, Codec }) => {
      const findEncoder = Codec.findEncoder;
      Codec.findEncoder = function (id) {
        const x264 = id === AV_CODEC_ID_H264 ? Codec.findEncoderByName("libx264") : null;
        return x264 ?? findEncoder.call(this, id);
      };
    },
    () => {
      // node-av isn't where we look, say in a bundled server. FFmpeg's own
      // default is right everywhere but arm64 Linux, so carry on with it.
    },
  );
  return applied;
}
