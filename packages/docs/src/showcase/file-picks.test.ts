import { expect, it, vi } from "vitest";
import { FilePicks } from "./file-picks";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

it("hands over the prepared file", async () => {
  const picks = new FilePicks();
  const apply = vi.fn();
  await picks.run("photo", async () => "a", apply);
  expect(apply).toHaveBeenCalledWith("a");
});

it("drops a slow file when the same field got a newer one", async () => {
  const picks = new FilePicks();
  const slow = deferred<string>();
  const apply = vi.fn();
  const first = picks.run("photo", () => slow.promise, apply);
  await picks.run("photo", async () => "new", apply);
  slow.resolve("old");
  await first;
  expect(apply.mock.calls).toEqual([["new"]]);
});

it("keeps files of different fields apart", async () => {
  const picks = new FilePicks();
  const slow = deferred<string>();
  const apply = vi.fn();
  const first = picks.run("photo", () => slow.promise, apply);
  await picks.run("clip", async () => "clip", apply);
  slow.resolve("photo");
  await first;
  expect(apply.mock.calls).toEqual([["clip"], ["photo"]]);
});

it("drops every file on the way when the customer changes", async () => {
  const picks = new FilePicks();
  const slow = deferred<string>();
  const apply = vi.fn();
  const pick = picks.run("photo", () => slow.promise, apply);
  picks.cancel();
  slow.resolve("old");
  await pick;
  expect(apply).not.toHaveBeenCalled();
});

it("is busy until the file is handed over", async () => {
  const picks = new FilePicks();
  const slow = deferred<string>();
  let busyWhileApplying = false;
  const pick = picks.run(
    "photo",
    () => slow.promise,
    () => {
      busyWhileApplying = picks.busy;
    },
  );
  expect(picks.busy).toBe(true);
  slow.resolve("a");
  await pick;
  expect(busyWhileApplying).toBe(true);
  expect(picks.busy).toBe(false);
});

it("passes on a problem, but not one with a file nobody wants any more", async () => {
  const picks = new FilePicks();
  await expect(picks.run("photo", () => Promise.reject(new Error("bad")), vi.fn())).rejects.toThrow(
    "bad",
  );
  expect(picks.busy).toBe(false);

  const slow = deferred<string>();
  const old = picks.run("photo", () => slow.promise, vi.fn());
  picks.cancel();
  slow.reject(new Error("bad"));
  await expect(old).resolves.toBeUndefined();
});
