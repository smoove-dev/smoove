import { type CSSProperties, type Ref, useCallback, useEffect, useRef, useState } from "react";
import { ClientOnly, useHydrated } from "../components/client-only";
import { ShowcaseController } from "./controller";
import { FilePicks } from "./file-picks";
import {
  blobUrls,
  FileProblem,
  prepareAudio,
  preparePhoto,
  preparePhotos,
  releaseUnused,
} from "./files";
import type { Preset, ShowcaseModule, ShowcasePlayer, SwapState } from "./types";
import type { ShowcaseVideo } from "./videos";

export type Props = Record<string, unknown>;

const PLAYER_WAIT_MS = 15_000;
const IDLE: SwapState = { rebuilding: [], failed: [] };

/** The compiled composition reads smoove from the player's script, so that comes first. */
async function loadVideo(url: string): Promise<ShowcaseModule<Props>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the player script didn't load")), PLAYER_WAIT_MS);
  });
  try {
    await Promise.race([customElements.whenDefined("smoove-player"), tooLate]);
  } finally {
    clearTimeout(timer);
  }
  return import(/* @vite-ignore */ url);
}

/** One video with the values a visitor gives it. */
export function useShowcase(video: ShowcaseVideo) {
  const playerRef = useRef<HTMLElement | null>(null);
  const controllerRef = useRef<ShowcaseController<Props> | null>(null);
  const moduleRef = useRef<ShowcaseModule<Props> | null>(null);
  const picksRef = useRef(new FilePicks());
  const hydrated = useHydrated();

  const [presets, setPresets] = useState<Preset<Props>[]>([]);
  const [preset, setPreset] = useState<Preset<Props> | null>(null);
  const [props, setProps] = useState<Props>({});
  // Behind `props` while a new composition loads.
  const [shown, setShown] = useState<Props>({});
  const [swap, setSwap] = useState<SwapState>(IDLE);
  const [preparing, setPreparing] = useState<string[]>([]);
  const [problems, setProblems] = useState<Record<string, string>>({});
  /** A visitor's own photos, also those that are left out of the video. */
  const [own, setOwn] = useState<string[]>([]);
  const ownRef = useRef<string[]>([]);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    const player = playerRef.current;
    if (!hydrated || !player) return;
    const picks = picksRef.current;
    let left = false;
    setBroken(false);
    loadVideo(video.moduleUrl)
      .then((module) => {
        const first = module.presets[0];
        if (left || !first) return;
        const controller = new ShowcaseController<Props>({
          player: player as unknown as ShowcasePlayer,
          module,
          initial: first.props,
          onState: setSwap,
          onSwapped: (shown) => {
            setShown(shown);
            // A file that is still being prepared isn't in the props yet.
            if (!picks.busy) releaseUnused(blobUrls([shown, ownRef.current]));
          },
        });
        controller.start();
        controllerRef.current = controller;
        moduleRef.current = module;
        setPresets(module.presets);
        setPreset(first);
        setProps(first.props);
        setShown(first.props);
      })
      .catch((error: unknown) => {
        if (left) return;
        console.error("[showcase] the video didn't load:", error);
        setBroken(true);
      });
    return () => {
      left = true;
      picks.cancel();
      controllerRef.current?.dispose();
      controllerRef.current = null;
      moduleRef.current = null;
      releaseUnused(new Set());
    };
  }, [hydrated, video]);

  const update = useCallback((patch: Props) => {
    const controller = controllerRef.current;
    if (!controller) return;
    void controller.update(patch);
    setProps(controller.props);
  }, []);

  /** Show another entry, without the visitor's changes except the ones to keep. */
  const pick = useCallback(
    (next: Preset<Props>, changes: Props = {}) => {
      ownRef.current = [];
      setOwn([]);
      picksRef.current.cancel();
      setPreparing([]);
      setProblems({});
      setPreset(next);
      update({ ...next.props, ...changes });
    },
    [update],
  );

  const prepareFor = useCallback(
    async <T,>(prop: string, prepare: () => Promise<T>, apply: (ready: T) => void) => {
      setProblems(({ [prop]: _, ...others }) => others);
      setPreparing((all) => [...all.filter((other) => other !== prop), prop]);
      const done = () => setPreparing((all) => all.filter((other) => other !== prop));
      try {
        await picksRef.current.run(prop, prepare, (ready) => {
          done();
          apply(ready);
        });
      } catch (error) {
        done();
        const text = error instanceof FileProblem ? error.message : "That file can't be used.";
        setProblems((all) => ({ ...all, [prop]: text }));
      }
    },
    [],
  );

  const pickFile = useCallback(
    (kind: "photo" | "audio", prop: string, file: File) =>
      prepareFor<{ src: string }>(
        prop,
        () =>
          kind === "photo"
            ? preparePhoto(file)
            : prepareAudio(file, async (src) => moduleRef.current?.readTrack?.(src)),
        ({ src }) => update({ [prop]: src }),
      ),
    [prepareFor, update],
  );

  const pickPhotos = useCallback(
    (prop: string, files: File[]) =>
      prepareFor(
        prop,
        () => preparePhotos(files),
        ({ photos, skipped }) => {
          ownRef.current = photos;
          setOwn(photos);
          update({ [prop]: photos });
          if (skipped > 0) {
            const text = `${skipped} of ${files.length} photos didn't open in this browser. Try them as JPEG or PNG.`;
            setProblems((all) => ({ ...all, [prop]: text }));
          }
        },
      ),
    [prepareFor, update],
  );

  return {
    playerRef,
    presets,
    preset,
    props,
    size: video.size(shown),
    problems,
    failed: swap.failed,
    loading: [...swap.rebuilding, ...preparing],
    broken,
    update,
    pick,
    pickFile,
    own,
    pickPhotos,
  };
}

export type Showcase = ReturnType<typeof useShowcase>;

export function Stage({ video, showcase }: { video: ShowcaseVideo; showcase: Showcase }) {
  const { width, height } = showcase.size;
  return (
    <div className="showcase-stage" style={{ "--ratio": width / height } as CSSProperties}>
      <ClientOnly>
        <smoove-player
          ref={showcase.playerRef as Ref<HTMLElement>}
          aria-label={`${video.title} video`}
          controls
          loop
          initialframe={video.startFrame}
        />
      </ClientOnly>
      {showcase.broken ? (
        <p className="showcase-stage__broken" role="alert">
          The video didn't load. Reload the page to try again.
        </p>
      ) : null}
    </div>
  );
}
