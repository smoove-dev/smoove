import Konva from "konva";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getDefaultImageLoader,
  type ImageLoader,
  type LoadedImage,
  setDefaultImageLoader,
} from "../engine/runtime-defaults.js";
import { Image, type ImageConfig } from "./image.js";

/** What the DOM loader did to its `<img>`, in order. */
type Write = [key: "crossOrigin" | "src", value: unknown];

/** Build an `Image` against a stand-in `document` and report the writes to its `<img>`. */
function domWrites(config: Partial<ImageConfig>): Write[] {
  const writes: Write[] = [];
  const img = {
    set crossOrigin(value: unknown) {
      writes.push(["crossOrigin", value]);
    },
    set src(value: unknown) {
      writes.push(["src", value]);
    },
  };
  vi.stubGlobal("document", { createElement: () => img });
  new Image({ src: "https://example.com/a.png", ...config });
  return writes;
}

const SRC: Write = ["src", "https://example.com/a.png"];

function spyLoader(): ImageLoader & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  const loader = (...args: unknown[]) => {
    calls.push(args);
    const canvas = Konva.Util.createCanvasElement();
    return Promise.resolve(canvas as unknown as LoadedImage);
  };
  return Object.assign(loader, { calls });
}

const original = getDefaultImageLoader();

afterEach(() => {
  vi.unstubAllGlobals();
  setDefaultImageLoader(original);
});

describe("Image crossOrigin with the DOM loader", () => {
  it("asks for the image anonymously by default", () => {
    expect(domWrites({})).toEqual([["crossOrigin", "anonymous"], SRC]);
  });

  it("treats undefined as the default", () => {
    expect(domWrites({ crossOrigin: undefined })).toEqual([["crossOrigin", "anonymous"], SRC]);
  });

  it("passes use-credentials through, before src starts the request", () => {
    expect(domWrites({ crossOrigin: "use-credentials" })).toEqual([
      ["crossOrigin", "use-credentials"],
      SRC,
    ]);
  });

  it("never touches crossOrigin when it is null", () => {
    expect(domWrites({ crossOrigin: null })).toEqual([SRC]);
  });
});

describe("Image crossOrigin with other loaders", () => {
  it("hands the option to a per-node loader", () => {
    const loader = spyLoader();
    new Image({ src: "a", loader, crossOrigin: null });
    expect(loader.calls).toEqual([["a", { crossOrigin: null }]]);
  });

  it("hands the option to a registered default loader", () => {
    const loader = spyLoader();
    setDefaultImageLoader(loader);
    new Image({ src: "a", crossOrigin: "use-credentials" });
    expect(loader.calls).toEqual([["a", { crossOrigin: "use-credentials" }]]);
  });

  it("calls a loader with src alone when the option is not set", () => {
    const loader = spyLoader();
    new Image({ src: "a", loader });
    expect(loader.calls).toEqual([["a"]]);
  });
});
