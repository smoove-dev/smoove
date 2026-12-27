import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const register = vi.fn();
vi.mock("@mediabunny/server", () => ({ registerMediabunnyServer: register }));

/** A fresh copy of the module, since registration is once per process. */
async function load() {
  vi.resetModules();
  return (await import("./media-server.js")).registerServerMedia;
}

describe("explain", () => {
  const machine = { node: "22.18.0", platform: "linux", arch: "arm64", glibc: true };

  it("names every reason node-av can't load", async () => {
    const { explain } = await import("./media-server.js");
    const both = explain({ ...machine, node: "20.11.0", glibc: false });
    expect(both).toMatch(/Node 22\.18 or newer \(this is Node 20\.11\.0\) and a Linux with glibc/);
    expect(both).toContain("Reinstall");
    expect(explain({ ...machine, node: "22.17.0" })).not.toContain("glibc");
    expect(explain({ ...machine, glibc: false })).not.toContain("22.18");
    expect(explain(machine)).toContain("installed for linux-arm64");
  });
});

describe("registerServerMedia", () => {
  beforeEach(() => register.mockClear());
  afterEach(() => vi.restoreAllMocks());

  it("never probes for hardware by default", async () => {
    const registerServerMedia = await load();
    await registerServerMedia();
    // `null` turns hardware off; leaving the key out would start a probe.
    expect(register).toHaveBeenCalledExactlyOnceWith({ hardwareContext: null });
  });

  it("lets Mediabunny detect hardware when asked to", async () => {
    const registerServerMedia = await load();
    await registerServerMedia({ hardwareAcceleration: true });
    expect(register).toHaveBeenCalledExactlyOnceWith({});
  });

  it("warns when a later call asks for something else", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const registerServerMedia = await load();
    await registerServerMedia();
    await registerServerMedia();
    await registerServerMedia({ hardwareAcceleration: false });
    expect(warn).not.toHaveBeenCalled();
    await registerServerMedia({ hardwareAcceleration: true });
    expect(warn).toHaveBeenCalledOnce();
    expect(register).toHaveBeenCalledOnce();
  });

  it("warns when the encoder loaded before anything asked for hardware", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const registerServerMedia = await load();
    await (await import("./media-server.js")).loadServerMedia();
    await registerServerMedia({ hardwareAcceleration: true });
    expect(warn).toHaveBeenCalledOnce();
  });
});
