import { type InputVideoTrack, type VideoSample, VideoSampleSink } from "mediabunny";

/** The parts of Mediabunny's decoder used here. Its types leave them out. */
type Decoder = {
  customDecoder?: { decode(packet: unknown): unknown; flush(): unknown } | null;
};
type Internals = { _createDecoder?(...args: unknown[]): Promise<Decoder> };

export type StoppableSamples = {
  samples: AsyncGenerator<VideoSample, void, unknown>;
  /** Skip the packets that still wait for the decoder. The samples end with it. */
  stop(): void;
};

/**
 * The samples of a video from `start` on, with a way to stop decoding at once.
 *
 * Mediabunny gives the decoder up to 40 packets ahead. When its iterator is closed,
 * it still decodes all of those before it frees the decoder, and nothing waits for
 * that, so seeks that are given up one after another add up. Mediabunny has no way
 * to drop these packets, so this reaches into it. If a later version looks different
 * inside, they are decoded again, and `aborted-seeks.test.ts` fails.
 */
export function stoppableSamples(track: InputVideoTrack, start: number): StoppableSamples {
  // One sink for each iterator, so that the decoder it creates is the one to stop.
  const sink = new VideoSampleSink(track);
  const internals = sink as unknown as Internals;
  const create = internals._createDecoder;
  let decoder: Decoder | null = null;
  if (create) {
    internals._createDecoder = async (...args) => {
      decoder = await create.apply(sink, args);
      return decoder;
    };
  }
  const samples = sink.samples(start);
  return {
    samples,
    stop() {
      // Ends the reading of packets. It doesn't wait for a pending `next()`.
      void samples.return();
      const custom = decoder?.customDecoder;
      if (!custom) return;
      custom.decode = () => {};
      custom.flush = () => {};
    },
  };
}
