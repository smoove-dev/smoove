import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { stuckServer } from "../test/stuck-server.js";
import { buildEnvelope } from "./envelope.js";

const crash = vi.fn();
beforeAll(() => void process.on("unhandledRejection", crash));
afterAll(() => {
  process.off("unhandledRejection", crash);
  expect(crash).not.toHaveBeenCalled();
});

it.for([
  "silent",
  "stalls",
] as const)("rejects at once and hangs up when the server %s", async (how, { onTestFinished }) => {
  const server = await stuckServer(how);
  onTestFinished(() => server.close());
  const abort = new AbortController();
  const reason = new Error("not needed any more");
  const ended = vi.fn();
  buildEnvelope(server.url, { signal: abort.signal }).then(() => ended("done"), ended);
  await vi.waitFor(() => expect(server.open).toBe(1));
  await new Promise((resolve) => setTimeout(resolve, 200)); // reads all that was sent
  expect(ended).not.toHaveBeenCalled();

  abort.abort(reason);
  await vi.waitFor(() => expect(ended).toHaveBeenCalledWith(reason), 500);
  // An open connection keeps Node alive.
  await vi.waitFor(() => expect(server.open).toBe(0), 500);
  const { requests } = server;
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(server.requests).toBe(requests);
});

it("asks for nothing when the signal is aborted already", async ({ onTestFinished }) => {
  const server = await stuckServer("silent");
  onTestFinished(() => server.close());
  const reason = new Error("never mind");
  await expect(buildEnvelope(server.url, { signal: AbortSignal.abort(reason) })).rejects.toBe(
    reason,
  );
  expect(server.requests).toBe(0);
});
