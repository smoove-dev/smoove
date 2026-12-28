import "konva/skia-backend";
import { Composition, Sequence } from "@smoove/core";
import Konva from "konva";
import { beforeAll, describe, expect, it, vi } from "vitest";

/** The parts of the player that a layout reads, without a DOM. */
interface TestPlayer {
  clientWidth: number;
  clientHeight: number;
  _comp: Composition;
  _scaleEl: { style: Record<string, string> };
  _layout(): void;
}

let createPlayer: (comp: Composition) => TestPlayer;

beforeAll(async () => {
  vi.stubGlobal(
    "HTMLElement",
    class {
      clientWidth = 0;
      clientHeight = 0;
      getAttribute(): null {
        return null;
      }
      dispatchEvent(): boolean {
        return true;
      }
    },
  );
  vi.stubGlobal("customElements", { get: () => undefined, define: () => {} });
  const { SmoovePlayer } = await import("./smoove-player.js");
  createPlayer = (comp) => {
    const player = new SmoovePlayer() as unknown as TestPlayer;
    player._comp = comp;
    player._scaleEl = { style: {} };
    return player;
  };
  return () => vi.unstubAllGlobals();
});

/** A 2x1 black and white image scaled to 400x200, the edge at x = 200. */
function scene(imageSmoothingEnabled: boolean) {
  const comp = new Composition({
    id: "smoothing",
    fps: 30,
    durationInFrames: 10,
    width: 400,
    height: 200,
  });
  const source = Konva.Util.createCanvasElement();
  source.width = 2;
  source.height = 1;
  const ctx = source.getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = "rgb(0,0,0)";
  ctx.fillRect(0, 0, 1, 1);
  ctx.fillStyle = "rgb(255,255,255)";
  ctx.fillRect(1, 0, 1, 1);
  const seq = new Sequence({ imageSmoothingEnabled });
  seq.add(new Konva.Image({ image: source, width: 400, height: 200 }));
  comp.add(seq);
  return { player: createPlayer(comp), seq };
}

function layoutAt(player: TestPlayer, width: number): void {
  player.clientWidth = width;
  player.clientHeight = width / 2;
  player._layout();
}

/** Red channel just left of the edge, and the ratio it was drawn at. */
function leftOfEdge(seq: Sequence) {
  seq.draw(); // the player's repaint is batched to the next animation frame
  const canvas = seq.getNativeCanvasElement();
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const x = Math.round(canvas.width * 0.48);
  return {
    ratio: seq.getCanvas().getPixelRatio(),
    red: ctx.getImageData(x, canvas.height / 2, 1, 1).data[0] as number,
  };
}

describe("image smoothing after the player changes the pixel ratio", () => {
  it("stays off on mount and on resize", () => {
    vi.stubGlobal("devicePixelRatio", 2);
    const { player, seq } = scene(false);
    layoutAt(player, 300);
    expect(leftOfEdge(seq)).toEqual({ ratio: 1.5, red: 0 });
    layoutAt(player, 400);
    expect(leftOfEdge(seq)).toEqual({ ratio: 2, red: 0 });
  });

  it("stays on for other layers", () => {
    vi.stubGlobal("devicePixelRatio", 2);
    const { player, seq } = scene(true);
    layoutAt(player, 300);
    const { ratio, red } = leftOfEdge(seq);
    expect(ratio).toBe(1.5);
    expect(red).toBeGreaterThan(50);
    expect(red).toBeLessThan(200);
  });
});
