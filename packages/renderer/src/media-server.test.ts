import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const register = vi.fn();
vi.mock("@mediabunny/server", () => ({ registerMediabunnyServer: register }));

/** A fresh copy of the module, since registration is once per process. */
async function load() {
  vi.resetModules();
  return (await import("./media-server.js")).registerServerMedia;
}

describe("registerServerMedia", () => {
  beforeEach(() => register.mockClear());
  afterEach(() => vi.restoreAllMocks());

  it("never probes for hardware by default", async () => {
    const registerServerMedia = await load();
    registerServerMedia();
    // `null` turns hardware off; leaving the key out would start a probe.
    expect(register).toHaveBeenCalledExactlyOnceWith({ hardwareContext: null });
  });

  it("lets Mediabunny detect hardware when asked to", async () => {
    const registerServerMedia = await load();
    registerServerMedia({ hardwareAcceleration: true });
    expect(register).toHaveBeenCalledExactlyOnceWith({});
  });

  it("warns when a later call asks for something else", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const registerServerMedia = await load();
    registerServerMedia();
    registerServerMedia();
    registerServerMedia({ hardwareAcceleration: false });
    expect(warn).not.toHaveBeenCalled();
    registerServerMedia({ hardwareAcceleration: true });
    expect(warn).toHaveBeenCalledOnce();
    expect(register).toHaveBeenCalledOnce();
  });
});
