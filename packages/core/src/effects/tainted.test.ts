import Konva from "konva";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type GlCompositor, setCompositorFactory } from "../gl/compositor.js";
import { initNodeEffects } from "./apply.js";
import type { EffectPass, SmooveEffect } from "./contract.js";

// skia-canvas has no notion of a tainted canvas, so these tests raise the error
// a browser raises when a pass reads one back.
function securityError(): Error {
  const err = new Error("The canvas has been tainted by cross-origin data.");
  err.name = "SecurityError";
  return err;
}

function effect(...passes: EffectPass[]): SmooveEffect {
  return {
    _fxEffect: true,
    enabled: () => true,
    passes: () => passes,
    attach: () => {},
    detach: () => {},
  };
}

const throwing = (err: Error): EffectPass => ({
  kind: "pixels",
  run: () => {
    throw err;
  },
});

const shader: EffectPass = { kind: "shader", fragment: "", uniforms: {} };

const redden: EffectPass = {
  kind: "composite",
  run: (ctx, fc) => {
    ctx.fillStyle = "rgb(255,0,0)";
    ctx.fillRect(0, 0, fc.width, fc.height);
  },
};

function scene(chain: SmooveEffect[]) {
  Konva.pixelRatio = 1;
  // Each test draws by hand. A delayed redraw would throw after its test ended.
  Konva.autoDrawEnabled = false;
  const stage = new Konva.Stage({ width: 100, height: 100 });
  const layer = new Konva.Layer();
  const rect = new Konva.Rect({ x: 20, y: 20, width: 40, height: 40, fill: "black" });
  stage.add(layer);
  layer.add(rect);
  rect.setAttr("effects", chain);
  initNodeEffects(rect);
  return layer;
}

function centre(layer: Konva.Layer): number[] {
  const ctx = layer.getCanvas().getContext() as unknown as { _context: CanvasRenderingContext2D };
  return [...ctx._context.getImageData(40, 40, 1, 1).data];
}

afterEach(() => {
  Konva.autoDrawEnabled = true;
  vi.unstubAllGlobals();
  setCompositorFactory(null);
  vi.restoreAllMocks();
});

describe("effects on a tainted canvas", () => {
  it("draws the node without the pixel pass and says why once", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const layer = scene([effect(throwing(securityError()))]);
    layer.draw();
    layer.draw();
    expect(centre(layer)).toEqual([0, 0, 0, 255]);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toMatch(/crossOrigin/);
  });

  it("does the same for a shader pass", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    setCompositorFactory(
      () =>
        ({
          renderPass: () => {
            throw securityError();
          },
        }) as unknown as GlCompositor,
    );
    const layer = scene([effect(shader)]);
    layer.draw();
    expect(centre(layer)).toEqual([0, 0, 0, 255]);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("still runs the passes that don't read pixels", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const layer = scene([effect(throwing(securityError()), redden)]);
    layer.draw();
    expect(centre(layer)).toEqual([255, 0, 0, 255]);
  });

  it("clears pooled canvases by resizing in a browser, and only there", () => {
    // reset() and clearRect() leave a tainted canvas tainted, so a pooled one
    // would carry the taint to the next node of its size. A css-only chain never
    // reads pixels, so it would do that without any error.
    const css: EffectPass = { kind: "css", filter: "blur(1px)" };
    const layer = scene([effect(css)]);
    layer.draw();
    const canvas = Konva.Util.createCanvasElement();
    const set = vi.spyOn(Object.getPrototypeOf(canvas), "width", "set");
    layer.draw();
    expect(set).toHaveBeenCalledTimes(0);

    vi.stubGlobal("document", { createElement: () => Konva.Util.createCanvasElement() });
    layer.draw();
    expect(set).toHaveBeenCalledTimes(2); // the work canvas and the css scratch
  });

  it("lets any other error through", () => {
    const layer = scene([effect(throwing(new Error("bug in the effect")))]);
    expect(() => layer.draw()).toThrow("bug in the effect");
  });
});
