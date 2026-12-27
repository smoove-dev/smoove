import "konva/skia-backend";
import { Composition, Rect, Sequence } from "@smoove/core";
import Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineRegistry } from "../registry/define-registry.js";
import { createStore } from "../store/store.js";
import type { RegistryEntry } from "../types.js";
import { buildMark } from "./mark.js";

const entry: RegistryEntry = { id: "promo", title: "Promo", composition: () => null as never };
const AREA = { x: 10, y: 10, width: 60, height: 60 };

function scene(): Composition {
  const comp = new Composition({
    id: "promo",
    fps: 30,
    durationInFrames: 30,
    width: 200,
    height: 100,
  });
  const seq = new Sequence();
  seq.add(new Rect({ name: "card", x: 20, y: 20, width: 40, height: 40, fill: "white" }));
  comp.add(seq);
  return comp;
}

/** Make the first canvas exported throw `name`, as a tainted one does in a browser. */
function failFirstExport(name: string) {
  const proto = Object.getPrototypeOf(Konva.Util.createCanvasElement());
  const original = proto.toDataURL;
  const exported: HTMLCanvasElement[] = [];
  vi.spyOn(proto, "toDataURL").mockImplementation(function (this: HTMLCanvasElement) {
    exported.push(this);
    if (exported.length > 1) return original.call(this, "image/png");
    const err = new Error("Tainted canvases may not be exported.");
    err.name = name;
    throw err;
  });
  return exported;
}

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => Konva.Util.createCanvasElement() });
  vi.spyOn(console, "debug").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("buildMark on a tainted frame", () => {
  it("still marks the nodes, with a placeholder image of the same size", async () => {
    const exported = failFirstExport("SecurityError");
    const { mark, png } = await buildMark(scene(), "promo", AREA);
    expect(mark.nodes.map((n) => n.name)).toEqual(["card"]);
    expect(png.size).toBeGreaterThan(0);
    // The tainted canvas stays unreadable, so the placeholder must be another.
    expect(exported[1]).not.toBe(exported[0]);
    expect([exported[1]?.width, exported[1]?.height]).toEqual([200, 100]);
  });

  it("replaces an earlier mark", async () => {
    failFirstExport("SecurityError");
    const store = createStore({ registry: defineRegistry([entry]) });
    store.restoreMark({ id: "old", composition: "promo", frame: 3, rect: AREA });
    store.setMarkSink({
      send: async (rect) => {
        const { mark } = await buildMark(scene(), "promo", rect);
        return { id: mark.id, composition: "promo", frame: mark.frame, rect };
      },
      clear: async () => {},
    });
    await store.drawMark(AREA);
    expect(store.mark.get()?.id).not.toBe("old");
  });

  it("lets any other error through", async () => {
    failFirstExport("Error");
    await expect(buildMark(scene(), "promo", AREA)).rejects.toThrow("Tainted canvases");
  });
});
