import { expect, it } from "vitest";
import { defineRegistry } from "../registry/define-registry.js";
import { createStore } from "../store/store.js";
import { regionFrames } from "./region.js";

const store = () => createStore({ registry: defineRegistry([]) });

it("keeps a region inside the composition as it is", () => {
  expect(regionFrames({ in: 3, out: 9 }, 15)).toEqual({ from: 3, to: 9 });
});

it("fills in an unset end", () => {
  expect(regionFrames({ in: 3, out: null }, 15)).toEqual({ from: 3, to: 14 });
  expect(regionFrames({ in: null, out: 9 }, 15)).toEqual({ from: 0, to: 9 });
  expect(regionFrames({ in: 0, out: null }, 1)).toEqual({ from: 0, to: 0 });
});

it("stays inside when both ends are marked on the last or the first frame", () => {
  const s = store();
  s.setRegionIn(14);
  s.setRegionOut(14);
  expect(regionFrames(s.region.get(), 15)).toEqual({ from: 14, to: 14 });
  s.clearRegion();
  s.setRegionOut(0);
  s.setRegionIn(0);
  expect(regionFrames(s.region.get(), 15)).toEqual({ from: 0, to: 0 });
});

it("follows a composition that got shorter", () => {
  expect(regionFrames({ in: 5, out: 40 }, 15)).toEqual({ from: 5, to: 14 });
  expect(regionFrames({ in: 20, out: 40 }, 15)).toEqual({ from: 14, to: 14 });
});
