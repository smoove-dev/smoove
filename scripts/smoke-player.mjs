#!/usr/bin/env node
// Check how <smoove-player> behaves inside someone else's page: load the built
// script-tag player in headless Chrome and run each entry of PAGES in a page of
// its own. The player's unit tests have no browser, so what needs one goes here.
//
// Needs built packages (`pnpm build`) and Chrome (SMOOVE_BROWSER to name one).
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, runInChrome } from "./chrome.mjs";

/** A picture of one pixel. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

/**
 * Runs animation frames from a timer, because real ones can hang on Linux, and
 * notes what is on screen after each one, as the browser would paint it.
 */
const FRAMES = `
  window.painted = [];
  window.watched = null;
  let callbacks = new Map();
  let lastId = 0;
  window.requestAnimationFrame = (callback) => (callbacks.set(++lastId, callback), lastId);
  // Real ones may never come in a page that isn't painted.
  const observers = [];
  window.ResizeObserver = class {
    constructor(callback) { observers.push(callback); }
    observe() {}
    disconnect() {}
  };
  window.resized = () => observers.forEach((callback) => callback());
  // Real idle time depends on the machine.
  window.requestIdleCallback = (run) => setTimeout(run, 20);
  window.cancelIdleCallback = clearTimeout;
  window.cancelAnimationFrame = (id) => void callbacks.delete(id);
  setInterval(() => {
    const now = performance.now();
    const run = callbacks;
    callbacks = new Map();
    for (const callback of run.values()) callback(now);
    if (watched) painted.push(onScreen(watched));
  }, 16);
  /** The color in the middle of what the player shows. */
  window.onScreen = (player) => {
    const colors = [];
    for (const canvas of player.querySelectorAll(".smoove-player__canvas canvas")) {
      if (getComputedStyle(canvas).visibility === "hidden" || canvas.style.display === "none") continue;
      const [r, g, b, a] = canvas.getContext("2d")
        .getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
      if (a) colors.push(NAMES[[r, g, b]] ?? [r, g, b].join());
    }
    return colors.join("+") || "blank";
  };
  const NAMES = {
    "255,0,0": "red", "0,255,0": "lime", "0,0,255": "blue", "255,255,0": "yellow", "0,0,0": "black",
  };
`;

/**
 * `before` is a classic script that runs before the player loads, `body` is the
 * markup, and `test` is module code that runs after it and throws when something
 * is wrong. `equal` and `makeComp` (see HELPERS) are in scope in every test.
 */
const PAGES = [
  {
    name: "frameupdate stays on the player",
    body: `<smoove-player></smoove-player><div id="host"></div>`,
    test: `
      const inner = document.createElement("smoove-player");
      host.attachShadow({ mode: "open" }).append(inner);
      const outer = document.querySelector("smoove-player");
      const seen = { document: 0, host: 0, outer: 0, inner: 0 };
      outer.composition = makeComp();
      inner.composition = makeComp();
      document.addEventListener("frameupdate", () => seen.document++);
      host.addEventListener("frameupdate", () => seen.host++);
      outer.addEventListener("frameupdate", () => seen.outer++);
      inner.addEventListener("frameupdate", () => seen.inner++);
      outer.seekTo(10);
      inner.seekTo(10);
      equal(JSON.stringify(seen), '{"document":0,"host":0,"outer":1,"inner":1}', "frameupdate");
    `,
  },
  {
    name: "other events still bubble",
    body: `<smoove-player></smoove-player>`,
    test: `
      let seeked = 0;
      document.addEventListener("seeked", () => seeked++);
      const player = document.querySelector("smoove-player");
      player.composition = makeComp();
      player.seekTo(10);
      equal(seeked, 1, "seeked on the document");
    `,
  },
  // Real fullscreen needs a click, so these pages fake `fullscreenElement`.
  {
    name: "one fullscreen change sends one event",
    body: `<smoove-player></smoove-player><div id="other"></div>`,
    test: `
      const player = document.querySelector("smoove-player");
      const change = fakeFullscreen(document);
      const sent = [];
      let onDocument = 0;
      player.addEventListener("fullscreenchange", (e) => sent.push(e.detail));
      document.addEventListener("fullscreenchange", () => onDocument++);
      change(other);
      equal(JSON.stringify(sent), "[]", "events when something else goes fullscreen");
      change(player);
      equal(JSON.stringify(sent), '[{"isFullscreen":true}]', "events after entering");
      equal(onDocument, 2, "events on the document");
      change(other);
      change(other);
      equal(JSON.stringify(sent), '[{"isFullscreen":true},{"isFullscreen":false}]', "events after leaving");
    `,
  },
  {
    name: "fullscreen works in a shadow root",
    body: `<div id="host"></div>`,
    test: `
      const player = document.createElement("smoove-player");
      const root = host.attachShadow({ mode: "open" });
      root.append(player);
      let sent = 0;
      let left = 0;
      document.exitFullscreen = async () => void left++;
      player.addEventListener("fullscreenchange", () => sent++);
      fakeFullscreen(root)(player);
      equal(player.isFullscreen(), true, "isFullscreen()");
      equal(player.hasAttribute("fullscreen"), true, "fullscreen attribute");
      equal(sent, 1, "events");
      player.toggleFullscreen();
      equal(left, 1, "calls to exitFullscreen");
    `,
  },
  {
    name: "a moved player forgets fullscreen",
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const change = fakeFullscreen(document);
      change(player);
      equal(player.state.fullscreen.get(), true, "fullscreen before the move");
      player.remove();
      change(null);
      document.body.append(player);
      equal(player.state.fullscreen.get(), false, "fullscreen after the move");
      equal(player.hasAttribute("fullscreen"), false, "fullscreen attribute");
    `,
  },
  {
    name: "keeps the page's Konva",
    // `var`, because a global made that way can't be deleted.
    before: `
      var Konva = { mine: true };
      window.logged = [];
      console.error = (...args) => logged.push(args.join(" "));
    `,
    body: `<smoove-player></smoove-player>`,
    test: `
      equal(window.Konva.mine, true, "window.Konva is the page's");
      equal(typeof window.SmooveKonva?.Stage, "function", "SmooveKonva.Stage");
      equal(logged.join(), "", "errors logged");
      const comp = makeComp();
      equal(comp instanceof window.SmooveKonva.Stage, true, "one Konva for core and the player");
      document.querySelector("smoove-player").composition = comp;
      equal(document.querySelectorAll("smoove-player canvas").length, 1, "canvases");
    `,
  },
  {
    name: "sets Konva when the page has none",
    body: "",
    test: `equal(!!window.Konva && window.Konva === window.SmooveKonva, true, "same Konva");`,
  },
  {
    name: "is a labelled group",
    body: `
      <smoove-player aria-label="Intro"></smoove-player>
      <smoove-player role="region" aria-label="Intro"></smoove-player>
    `,
    test: `
      const [player, region] = document.querySelectorAll("smoove-player");
      equal(player.getAttribute("role"), "group", "role");
      equal(player.getAttribute("tabindex"), "0", "tabindex");
      const stage = player.querySelector(".smoove-player__stage");
      equal(stage.getAttribute("aria-hidden"), "true", "aria-hidden of the stage");
      equal(region.getAttribute("role"), "region", "the author's role");
    `,
  },
  {
    name: "a decorative player is not a tab stop",
    body: `
      <smoove-player aria-hidden="true"></smoove-player>
      <smoove-player aria-hidden="true" tabindex="-1"></smoove-player>
    `,
    test: `
      const [player, authored] = document.querySelectorAll("smoove-player");
      const tabs = () => [player, authored].map((p) => p.getAttribute("tabindex")).join();
      equal(tabs(), ",-1", "tabindex when hidden");
      for (const p of [player, authored]) p.removeAttribute("aria-hidden");
      equal(tabs(), "0,-1", "tabindex when shown");
      for (const p of [player, authored]) p.setAttribute("aria-hidden", "true");
      equal(tabs(), ",-1", "tabindex when hidden again");
    `,
  },
  {
    // A one-second composition whose image takes 1.5 seconds: it used to end first.
    name: "autoplay waits for a slow image",
    body: `<smoove-player autoplay></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const { comp, image } = makeImageComp("/slow.png");
      const events = record(player);
      player.composition = comp;
      equal(events.join(), "waiting", "events before the image");
      equal(player.state.buffering.get(), true, "state.buffering");
      equal(comp.getLayers()[0].visible(), true, "the scene is visible");
      let shown;
      player.addEventListener("play", () => (shown = !!image.findOne("Image").image()));
      await heard(player, "play");
      equal(shown, true, "the image is there when playback starts");
      equal(events.join(), "waiting,canplay,play", "events");
      equal(player.state.buffering.get(), false, "state.buffering after the wait");
    `,
  },
  {
    name: "a missing image doesn't stop playback",
    body: `<smoove-player autoplay></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      player.composition = makeImageComp("/missing.png").comp;
      await heard(player, "play");
      equal(events.join(), "waiting,canplay,play", "events");
    `,
  },
  {
    name: "canplay comes once when nothing has to load",
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      let onDocument = 0;
      document.addEventListener("canplay", () => onDocument++);
      player.composition = makeComp();
      equal(events.join(), "canplay", "events");
      player.seekTo(10);
      equal(events.join(), "canplay", "events after a seek");
      equal(onDocument, 0, "canplay on the document");
      player.composition = makeComp();
      equal(events.join(), "canplay,canplay", "events after a second composition");
    `,
  },
  {
    name: "a second press cancels a start that waits",
    body: `<smoove-player controls></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      player.composition = makeImageComp("/slow.png").comp;
      const button = async () => {
        const toggle = player.querySelector("smoove-player-play-toggle-button");
        await toggle.updateComplete;
        return toggle.querySelector("button");
      };
      (await button()).click();
      equal(player.state.playPending.get(), true, "state.playPending");
      equal((await button()).getAttribute("aria-label"), "Pause", "label while it waits");
      (await button()).click();
      equal(player.state.playPending.get(), false, "state.playPending after the second press");
      equal((await button()).getAttribute("aria-label"), "Play", "label after the second press");
      await heard(player, "canplay");
      equal(player.isPlaying(), false, "isPlaying()");
      equal(events.join(), "waiting,canplay", "events");
    `,
  },
  {
    name: "seeking with the bar keeps a start that waits",
    body: `<smoove-player controls style="display: block; width: 320px; height: 180px"></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      player.composition = makeImageComp("/slow.png").comp;
      const progress = player.querySelector("smoove-player-progress");
      await progress.updateComplete;
      player.play();
      progress.firstElementChild.dispatchEvent(new PointerEvent("pointerdown", { clientX: 0 }));
      equal(player.state.playPending.get(), false, "state.playPending during the drag");
      window.dispatchEvent(new PointerEvent("pointerup"));
      equal(player.state.playPending.get(), true, "state.playPending after the drag");
    `,
  },
  {
    name: "a removed player reports nothing, and waits again when it is back",
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      player.composition = makeImageComp("/slow.png").comp;
      player.remove();
      equal(events.join(), "waiting", "events after the removal");
      document.body.append(player);
      equal(events.join(), "waiting,waiting", "events after the return");
      player.composition = null;
      equal(player.state.buffering.get(), false, "state.buffering without a composition");
    `,
  },
  {
    name: "a playlist plays through without a blank frame",
    before: FRAMES,
    body: `<smoove-player autoplay style="display: block; width: 320px; height: 180px"></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player, ["itemchange", "itemended"]);
      let playing = 0;
      player.playlist = [plain("red"), plain("lime"), plain("blue")];
      player.addEventListener("play", () => {
        watched = player;
        player.state.playing.subscribe(() => playing++);
      });
      await heard(player, "ended");
      await drawn();
      watched = null;
      // Every composition is yellow in its last frame, so this also shows that it was seen.
      equal(distinct(painted), "red,yellow,lime,yellow,blue,yellow", "painted");
      equal(events.join(), "waiting,itemchange,canplay,play,itemended,itemchange,canplay," +
        "itemended,itemchange,canplay,itemended,ended", "events");
      equal(playing, 1, "changes of state.playing");
      equal(player.state.index.get() + " of " + player.state.count.get(), "2 of 3", "place");
      player.play();
      await heard(player, "itemchange");
      equal(player.state.index.get(), 0, "place after playing again");
      equal(player.isPlaying(), true, "isPlaying() after playing again");
    `,
  },
  {
    name: "a playlist keeps the picture until a slow composition is ready",
    before: FRAMES,
    body: `<smoove-player controls style="display: block; width: 320px; height: 180px"></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player, ["itemchange"]);
      const slow = async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return plain("lime")();
      };
      player.playlist = [plain("red", { frames: 900 }), slow];
      await heard(player, "canplay");
      player.play();
      events.length = 0;
      watched = player;
      player.next();
      equal(events.join(), "waiting", "events right after next()");
      equal(player.state.index.get(), 0, "state.index while it waits");
      equal(player.state.playPending.get(), true, "state.playPending");
      equal(player.state.buffering.get(), true, "state.buffering");
      const toggle = player.querySelector("smoove-player-play-toggle-button");
      await toggle.updateComplete;
      equal(toggle.querySelector("button").ariaLabel, "Pause", "label while it waits");
      await heard(player, "itemchange");
      equal(distinct(painted), "red", "painted while it waited");
      await new Promise((resolve) => setTimeout(resolve));
      equal(events.join(), "waiting,itemchange,canplay", "events");
      equal(player.isPlaying(), true, "isPlaying() after the wait");
      equal(player.state.playPending.get(), false, "state.playPending after the wait");
    `,
  },
  {
    name: "pausing while a playlist waits",
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player, ["itemchange"]);
      player.playlist = [plain("red", { frames: 900 }), () => makeImageComp("/slow.png").comp];
      await heard(player, "canplay");
      player.play();
      player.next();
      player.toggle();
      equal(player.state.playPending.get(), false, "state.playPending");
      await heard(player, "itemchange");
      await new Promise((resolve) => setTimeout(resolve));
      equal(player.isPlaying(), false, "isPlaying()");
      equal(events.join(), "waiting,itemchange,canplay,play,waiting,pause,itemchange,canplay", "events");
    `,
  },
  {
    name: "a playlist mixes sizes and frame rates",
    before: FRAMES,
    body: `<smoove-player controls style="display: block; width: 320px; height: 180px"></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const change = fakeFullscreen(document);
      player.playlist = [
        plain("red", { width: 640, height: 360, fps: 30, frames: 60 }),
        plain("lime", { width: 90, height: 180, fps: 10, frames: 60 }),
      ];
      const time = player.querySelector("smoove-player-time");
      const shown = async () => {
        await time.updateComplete;
        return time.textContent.trim() + " at " + player.getScale();
      };
      await prepared(player);
      equal(await shown(), "0:00/0:02 at 0.5", "first");
      change(player);
      player.next();
      equal(await shown(), "0:00/0:06 at 1", "second");
      equal(player.isFullscreen(), true, "still fullscreen");
      const canvas = player.querySelector("canvas");
      equal(canvas.width + "x" + canvas.height, "270x540", "canvas");
      equal(onScreen(player), "lime", "on screen");
      // One that is prepared follows a resize too.
      player.previous();
      await prepared(player);
      player.style.width = "160px";
      resized();
      player.next();
      equal(player.getScale(), 1, "scale after a resize");
      equal(onScreen(player), "lime", "on screen after a resize");
    `,
  },
  {
    name: "a playlist carries the volume, mute and speed over",
    before: FRAMES,
    body: `<smoove-player volume="0.5"></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const settings = () => [player.getVolume(), player.isMuted(), player.getPlaybackRate()].join();
      player.playlist = [plain("red"), plain("lime"), plain("blue")];
      player.mute();
      await prepared(player);
      equal(settings(), "0.5,true,1", "muted before the first one was there");
      player.setVolume(0.25);
      player.setPlaybackRate(2);
      const events = record(player, ["volumechange", "mutechange", "ratechange"]);
      player.next();
      equal(settings(), "0.25,true,2", "after a switch");
      equal(player.composition.mixer.muted.get(), true, "the composition is muted");
      equal(events.join(), "canplay", "events");
    `,
  },
  {
    name: "a playlist with loop",
    before: FRAMES,
    body: `<smoove-player autoplay loop></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const seen = [];
      let ended = 0;
      player.addEventListener("ended", () => ended++);
      player.addEventListener("itemchange", (e) => seen.push(e.detail.previousIndex + ">" + e.detail.index));
      // These have a loop of their own, which must not stop the list from moving on.
      player.playlist = [plain("red", { loop: true }), plain("lime", { loop: true })];
      while (seen.length < 4) await heard(player, "itemchange");
      equal(seen.join(), "-1>0,0>1,1>0,0>1", "itemchange");
      equal(ended, 0, "ended");
      equal(player.isLooping() && player.state.loop.get(), true, "loop");
      player.toggleLoop();
      equal(player.isLooping() || player.state.loop.get(), false, "loop after toggling");
      await heard(player, "ended");
      equal(player.state.index.get(), 1, "place at the end");
    `,
  },
  {
    name: "a playlist that doesn't move on by itself",
    before: FRAMES,
    body: `<smoove-player autoplay no-auto-advance></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player, ["itemended", "itemchange"]);
      player.playlist = [plain("red"), plain("lime")];
      await heard(player, "itemended");
      await new Promise((resolve) => setTimeout(resolve, 200));
      equal(player.state.index.get(), 0, "place");
      equal(player.isPlaying() || player.state.playing.get(), false, "playing");
      player.play();
      equal(player.getCurrentFrame(), 0, "frame after playing again");
      await heard(player, "itemended");
      events.length = 0;
      player.next();
      player.play();
      await heard(player, "ended");
      equal(events.join(), "itemchange,canplay,play,itemended,ended", "events of the last one");
    `,
  },
  {
    name: "a playlist skips what fails",
    before: FRAMES,
    body: `<smoove-player autoplay></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const errors = [];
      player.addEventListener("error", (e) => {
        // The page counts every error that reaches the window as a failure.
        e.stopPropagation();
        errors.push(e.detail.index + ": " + e.detail.error.message);
      });
      player.playlist = [plain("red"), () => { throw new Error("broken"); }, "/missing.js", plain("blue")];
      await heard(player, "ended");
      equal(player.state.index.get(), 3, "place");
      equal(errors.length, 2, "errors");
      equal(errors[0], "1: broken", "first error");
      equal(errors[1].startsWith("2: "), true, "second error");
      player.goTo(1);
      await heard(player, "error");
      await drawn();
      equal(player.state.index.get(), 3, "place after trying it again");
      equal(player.state.buffering.get() || player.state.playPending.get(), false, "waiting");
      equal(onScreen(player), "yellow", "on screen");
    `,
  },
  {
    name: "a playlist can have modules and compositions",
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const mine = plain("blue")();
      player.playlist = ["module.js", mine];
      await prepared(player);
      const fromModule = player.composition;
      equal(fromModule.id(), "module", "id of the first");
      player.next();
      equal(player.composition, mine, "second");
      equal(onScreen(player), "blue", "on screen");
      player.previous();
      await heard(player, "itemchange");
      equal(player.composition, fromModule, "the module's composition is used again");
      equal(fromModule.getLayers().length, 1, "its layers");
    `,
  },
  {
    name: "composition and src end a playlist",
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const places = () => [player.playlist.length, player.state.index.get(), player.state.count.get()].join();
      const single = plain("red")();
      player.composition = single;
      await drawn();
      player.playlist = [plain("lime"), plain("blue")];
      equal(player.composition, single, "still the old one");
      equal(onScreen(player), "red", "on screen before the switch");
      await prepared(player);
      equal(onScreen(player), "lime", "on screen");
      equal(places(), "2,0,2", "with a list");
      const [layer] = player.composition.getLayers();
      player.composition = single;
      equal(places(), "0,-1,0", "after setting composition");
      equal(layer.getStage(), null, "what the list built is destroyed");
      equal(player.querySelectorAll(".smoove-player__canvas").length, 1, "boxes");
      player.playlist = [plain("lime")];
      await prepared(player);
      player.src = "/module.js";
      equal(places(), "0,-1,0", "after setting src");
      equal(onScreen(player), "lime", "on screen while src loads");
      await heard(player, "loaded");
      equal(player.composition.id(), "module", "after src loaded");
      player.playlist = [plain("lime")];
      await prepared(player);
      player.playlist = null;
      equal(player.composition, null, "composition after null");
      equal(onScreen(player), "blank", "on screen after null");
    `,
  },
  {
    name: "a playlist cleans up, also when the player leaves",
    before: FRAMES,
    body: `<smoove-player></smoove-player><div id="other"></div>`,
    test: `
      const player = document.querySelector("smoove-player");
      const { stages } = window.SmooveKonva;
      const list = [plain("red"), plain("lime"), plain("blue")];
      player.playlist = list;
      await prepared(player);
      for (const i of [1, 2, 1, 0, 2, 0, 1]) {
        player.goTo(i);
        await prepared(player);
      }
      equal(stages.length, 2, "stages after many switches");
      const { composition } = player;
      other.append(player);
      await prepared(player);
      equal(player.composition, composition, "the same one after a move");
      equal(player.state.index.get(), 1, "place after a move");
      equal(onScreen(player), "lime", "on screen after a move");
      player.remove();
      await new Promise((resolve) => setTimeout(resolve, 50));
      equal(stages.length, 0, "stages after the player left");
      other.append(player);
      await heard(player, "itemchange");
      equal(player.state.index.get(), 1, "place after coming back");
      equal(onScreen(player), "lime", "on screen after coming back");
    `,
  },
  {
    name: "a playlist player that was removed while it played comes back paused",
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const { stages } = window.SmooveKonva;
      const playing = () => [player.isPlaying(), player.state.playing.get()].join();
      const leave = async () => {
        player.remove();
        equal(playing(), "false,false", "playing right after the removal");
        await new Promise((resolve) => setTimeout(resolve, 50));
        equal(stages.length, 0, "stages while it is away");
        equal(playing(), "false,false", "playing while it is away");
      };
      player.playlist = [plain("red", { frames: 900 }), plain("lime")];
      await prepared(player);
      player.play();
      equal(playing(), "true,true", "playing before the removal");
      await leave();
      const events = record(player);
      document.body.append(player);
      await prepared(player);
      equal(playing(), "false,false", "playing after coming back");
      equal(player.state.playPending.get(), false, "state.playPending after coming back");
      equal(events.join(), "waiting,canplay", "events after coming back");
      player.play();
      await leave();
      player.autoPlay = true;
      events.length = 0;
      document.body.append(player);
      await prepared(player);
      equal(playing(), "true,true", "playing after coming back with autoplay");
      equal(events.join(), "waiting,canplay,play", "events with autoplay");
    `,
  },
  {
    name: "a moved player gives back a composition of the page",
    before: FRAMES,
    body: `<smoove-player></smoove-player><div id="other"></div>`,
    test: `
      const player = document.querySelector("smoove-player");
      const mine = plain("red", { frames: 900 })();
      player.playlist = [mine, plain("lime"), plain("blue")];
      await prepared(player);
      other.append(player);
      await prepared(player);
      player.play();
      player.next();
      equal(mine.isPlaying.get(), false, "it still plays");
      await prepared(player);
      equal(player.querySelectorAll(".smoove-player__canvas").length, 2, "boxes");
      equal(onScreen(player), "lime", "on screen");
    `,
  },
  {
    name: "a playlist listener can go back at the end",
    before: FRAMES,
    body: `<smoove-player autoplay></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player, ["itemchange", "itemended"]);
      player.addEventListener("itemended", () => player.seekTo(0), { once: true });
      player.playlist = [plain("red"), plain("lime")];
      await heard(player, "ended");
      equal(events.join(), "waiting,itemchange,canplay,play,itemended,itemended,itemchange,canplay," +
        "itemended,ended", "events");
    `,
  },
  {
    name: "a playlist takes over from a composition that plays",
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const single = plain("red", { frames: 900 })();
      player.composition = single;
      player.play();
      const events = record(player, ["itemchange"]);
      player.playlist = [plain("lime")];
      await heard(player, "itemchange");
      await drawn();
      equal(events.join(), "waiting,itemchange,canplay", "events");
      equal(player.isPlaying(), true, "plays on");
      equal(single.isPlaying.get(), false, "the old one plays");
    `,
  },
  {
    name: "a new playlist doesn't disturb what plays",
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      player.playlist = [plain("red", { frames: 900 })];
      await heard(player, "canplay");
      player.play();
      const { composition } = player;
      const events = record(player, ["itemchange"]);
      player.playlist = [plain("blue"), ...player.playlist, plain("lime")];
      equal(player.state.index.get() + " of " + player.state.count.get(), "1 of 3", "place");
      equal(player.composition === composition && player.isPlaying(), true, "still plays");
      watched = player;
      await drawn();
      player.playlist = [plain("lime")];
      await heard(player, "itemchange");
      await drawn();
      equal(distinct(painted), "red,lime", "painted");
      equal(events.join(), "waiting,itemchange,canplay", "events");
      equal(player.isPlaying(), true, "plays on");
    `,
  },
  {
    name: "a playlist's buttons and keys",
    before: FRAMES,
    body: `<smoove-player controls></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const [previous, next] = ["previous", "next"].map((name) =>
        player.querySelector("smoove-player-" + name + "-button"));
      const state = async () => {
        await Promise.all([previous.updateComplete, next.updateComplete]);
        return [previous, next].map((el) => el.hidden ? "hidden"
          : el.querySelector("button").ariaDisabled === "true" ? "off" : "on").join();
      };
      const said = () => player.querySelector("[role=status]")?.textContent;
      const press = (key, init) =>
        player.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey: true, ...init }));
      player.composition = makeComp();
      equal(await state(), "hidden,hidden", "without a list");
      player.playlist = [plain("red"), plain("lime"), plain("blue")];
      await prepared(player);
      equal(await state(), "off,on", "at the start");
      equal(said(), "", "said at the start");
      next.querySelector("button").focus();
      next.querySelector("button").click();
      equal(player.state.index.get(), 1, "place after a click");
      equal(said(), "2 of 3", "said after a click");
      equal(await state(), "on,on", "in the middle");
      await prepared(player);
      press("N");
      equal(player.state.index.get(), 2, "place after the key");
      equal(await state(), "on,off", "at the end");
      equal(document.activeElement, next.querySelector("button"), "focus at the end");
      press("N");
      await prepared(player);
      equal(player.state.index.get(), 2, "place after the key at the end");
      press("p", { shiftKey: false });
      press("P", { ctrlKey: true });
      equal(player.state.playPending.get() || player.state.buffering.get(), false, "other keys");
      press("P");
      await heard(player, "itemchange");
      equal(player.state.index.get(), 1, "place after the key back");
      equal(said(), "2 of 3", "said after the key back");
      player.goTo(2);
      await prepared(player);
      equal(said(), "", "said after the page moved");
      press("N");
      player.goTo(1);
      await heard(player, "itemchange");
      equal(said(), "", "said after a key that did nothing");
      player.goTo(2);
      await prepared(player);
      player.setAttribute("no-keyboard", "");
      press("P");
      equal(player.state.buffering.get(), false, "with no-keyboard");
      player.loop = true;
      equal(await state(), "on,on", "with loop");
    `,
  },
  {
    name: "captions follow the frame",
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const wrong = [];
      let frames = 0;
      player.addEventListener("frameupdate", ({ detail: { frame } }) => {
        frames++;
        const text = player.state.caption.get();
        if (text !== (frame < 10 ? "one" : frame < 20 ? "two" : "")) wrong.push(frame + ":" + text);
      });
      const comp = makeCaptionComp({ loop: true });
      player.composition = comp;
      equal(player.state.caption.get(), "one", "caption before anything happened");
      for (const frame of [9, 10, 20, 0]) player.seekTo(frame);
      frames = 0;
      player.play();
      await new Promise((resolve) => setTimeout(resolve, 700));
      equal(frames > 30, true, "played over the loop");
      player.setPlaybackRate(-1);
      await new Promise((resolve) => setTimeout(resolve, 700));
      equal(wrong.join(), "", "wrong captions");
    `,
  },
  {
    name: "captionchange stays on the player",
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const sent = [];
      let onDocument = 0;
      document.addEventListener("captionchange", () => onDocument++);
      player.composition = makeCaptionComp();
      player.addEventListener("captionchange", ({ detail }) => sent.push(detail));
      for (const frame of [10, 12, 20, 0]) player.seekTo(frame);
      equal(JSON.stringify(sent), JSON.stringify([
        { text: "two", frame: 10 }, { text: "", frame: 20 }, { text: "one", frame: 0 },
      ]), "captionchange");
      player.composition = null;
      equal(sent.at(-1).text, "", "text without a composition");
      equal(player.state.caption.get(), "", "state.caption without a composition");
      equal(onDocument, 0, "events on the document");
    `,
  },
  {
    name: "captions start hidden",
    before: FRAMES,
    body: `
      <style>smoove-player-controls { position: absolute; left: 0; right: 0; bottom: 0; height: 40px }</style>
      <smoove-player controls style="display: block; width: 320px; height: 180px"></smoove-player>
    `,
    test: `
      const player = document.querySelector("smoove-player");
      player.composition = makeCaptionComp();
      resized();
      const shown = () => {
        const el = player.querySelector(".smoove-player__captions");
        return el.checkVisibility({ visibilityProperty: true }) ? el.innerText.trim() : "hidden";
      };
      equal(shown(), "hidden", "at first");
      player.setAttribute("captions", "");
      equal(shown(), "one", "with the attribute");
      equal(player.state.captionsVisible.get(), true, "state.captionsVisible");
      const text = player.querySelector(".smoove-player__captions span").getBoundingClientRect();
      const box = player.getBoundingClientRect();
      const bar = player.querySelector("smoove-player-controls").getBoundingClientRect();
      equal(text.left >= box.left && text.right <= box.right && text.top >= box.top, true, "inside the player");
      equal(text.bottom <= bar.top, true, "above the bar, " + text.bottom + " and " + bar.top);
      equal(text.top > box.top + box.height / 2, true, "in the lower half");
      player.seekTo(20);
      equal(shown(), "hidden", "where there is no caption");
      player.seekTo(10);
      equal(shown(), "two", "after a seek");
      player.toggleCaptions();
      equal(shown(), "hidden", "after toggleCaptions()");
      equal(player.hasAttribute("captions"), false, "the attribute after toggleCaptions()");
      player.setCaptionsVisible(true);
      equal(shown(), "two", "after setCaptionsVisible(true)");
      player.removeAttribute("captions");
      equal(shown(), "hidden", "without the attribute");
      equal(player.state.captionsVisible.get(), false, "state.captionsVisible without it");
    `,
  },
  {
    name: "the transcript is there for screen readers",
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const lines = () => {
        const el = player.querySelector(".smoove-player__transcript");
        if (!el) return "none";
        equal(el.getAttribute("role") + " " + el.getAttribute("aria-label"), "group Transcript", "role and label");
        equal(el.closest("[aria-hidden=true]"), null, "hidden ancestor of the transcript");
        equal(getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility, "visible", "rendered");
        return [...el.querySelectorAll("p")].map((p) => p.textContent).join("|");
      };
      equal(lines(), "none", "without a composition");
      player.composition = makeCaptionComp({ transcript: "First.\\nSecond." });
      equal(lines(), "First.|Second.", "with a transcript");
      player.composition = makeCaptionComp();
      equal(lines(), "one|two", "with captions only");
      player.composition = makeCaptionComp({ transcript: "" });
      equal(lines(), "none", "with nothing to read");
      player.composition = makeComp();
      equal(lines(), "none", "without words");
      const caption = player.querySelector(".smoove-player__captions");
      equal(caption.getAttribute("aria-hidden"), "true", "aria-hidden of the visible caption");
    `,
  },
  {
    name: "captions are read aloud only when asked",
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const live = () => {
        const all = player.querySelectorAll("[aria-live]");
        equal(all.length <= 1, true, "live regions");
        equal(all[0]?.closest("[aria-hidden=true]") ?? null, null, "hidden ancestor");
        return all[0] ? all[0].getAttribute("aria-live") + ":" + all[0].textContent : "none";
      };
      player.composition = makeCaptionComp();
      equal(live(), "none", "by default");
      player.setAttribute("announce-captions", "");
      equal(live(), "polite:one", "with the attribute");
      equal(player.state.captionsVisible.get(), false, "state.captionsVisible");
      player.seekTo(10);
      equal(live(), "polite:two", "after a seek");
      player.removeAttribute("announce-captions");
      equal(live(), "none", "without the attribute");
    `,
  },
  {
    name: "a right-to-left caption",
    body: `<smoove-player captions></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const hebrew = "\\u05e9\\u05dc\\u05d5\\u05dd!";
      player.composition = makeCaptionComp({ captions: { 0: hebrew, 10: "one\\ntwo" } });
      const direction = (selector) => getComputedStyle(player.querySelector(selector)).direction;
      equal(direction(".smoove-player__captions span"), "rtl", "direction of the caption");
      equal(direction(".smoove-player__transcript p"), "rtl", "direction in the transcript");
      equal(direction(".smoove-player__transcript p:last-child"), "ltr", "direction of the English one");
      player.seekTo(10);
      equal(direction(".smoove-player__captions span"), "ltr", "direction after a seek");
      equal(player.querySelector(".smoove-player__captions span").innerText, "one\\ntwo", "line break");
    `,
  },
  {
    name: "autoplay waits for the first captions",
    before: FRAMES,
    body: `<smoove-player autoplay></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      let caption;
      player.addEventListener("play", () => (caption = player.state.caption.get()));
      player.composition = makeCaptionComp({ captions: () => later(300, { 0: "late" }) });
      equal(events.join(), "waiting", "events before the captions");
      equal(player.state.captionsAvailable.get(), false, "state.captionsAvailable before");
      await heard(player, "play");
      equal(events.join(), "waiting,canplay,play", "events");
      equal(caption, "late", "caption when playback starts");
      equal(player.state.captionsAvailable.get(), true, "state.captionsAvailable");
    `,
  },
  {
    name: "captions that fail don't stop playback",
    before: FRAMES,
    body: `<smoove-player autoplay captions></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      const errors = [];
      player.addEventListener("error", (event) => {
        event.stopPropagation();
        errors.push(event.detail);
      });
      player.composition = makeCaptionComp({
        captions: async () => { throw new Error("offline"); },
        transcript: "Still here.",
      });
      await heard(player, "play");
      equal(events.join(), "waiting,error,canplay,play", "events");
      equal(errors[0].error.message + "," + ("index" in errors[0]), "offline,false", "detail");
      equal(!!player.querySelector(".smoove-player__transcript"), true, "transcript");
      player.composition = makeComp();
      equal(!!player.querySelector(".smoove-player__transcript"), false, "transcript of the old one");
    `,
  },
  {
    name: "new props bring new words",
    before: FRAMES,
    body: `<smoove-player autoplay></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const said = () => player.state.caption.get() + "," +
        player.querySelector(".smoove-player__transcript").textContent;
      player.composition = makeCaptionComp({
        loop: true,
        props: { name: "Ada" },
        captions: ({ props }) => later(50, { 0: props.name }),
        transcript: ({ props }) => later(50, "Hi " + props.name),
      });
      await heard(player, "play");
      // Playback doesn't wait for the transcript.
      await drawn();
      equal(said(), "Ada,Hi Ada", "words at the start");
      const events = record(player);
      player.setProps({ name: "Grace" });
      await heard(player, "captionchange");
      await drawn();
      equal(said(), "Grace,Hi Grace", "words after setProps");
      equal(events.join(), "", "events");
      equal(player.isPlaying(), true, "isPlaying()");
    `,
  },
  {
    name: "a playlist changes the words with the picture",
    before: FRAMES,
    body: `<smoove-player captions></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const seen = () => [
        player.state.caption.get(),
        player.querySelector(".smoove-player__captions").textContent,
        player.querySelector(".smoove-player__transcript").textContent,
      ].join();
      let runs = 0;
      player.playlist = [
        plain("red", { captions: { 0: "first" }, transcript: "First." }),
        plain("lime", { captions: () => (runs++, later(10, { 0: "second" })), transcript: "Second." }),
      ];
      await prepared(player);
      equal(seen(), "first,first,First.", "words of the first one");
      equal(player.querySelectorAll(".smoove-player__transcript").length, 1, "transcripts on the page");
      equal(runs, 1, "runs before the switch");
      const events = record(player, ["itemchange", "captionchange"]);
      let atChange;
      player.addEventListener("itemchange", () => (atChange = seen()));
      player.next();
      equal(atChange, "second,second,Second.", "words in the itemchange listener");
      equal(events.join(), "itemchange,captionchange,canplay", "events");
      equal(player.state.captionsVisible.get(), true, "state.captionsVisible");
      equal(runs, 1, "runs after the switch");
    `,
  },
  {
    name: "a playlist shows the first frame while captions load",
    before: FRAMES,
    body: `<smoove-player style="display: block; width: 320px; height: 180px"></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const slow = () => later(1000, { 0: "late" });
      player.playlist = [plain("red", { frames: 900 }), plain("lime", { frames: 900, captions: slow })];
      await prepared(player);
      player.play();
      await drawn();
      const events = record(player, ["itemchange"]);
      watched = player;
      player.next();
      equal(events.join(), "itemchange,waiting", "events right after next()");
      equal(player.state.caption.get(), "", "caption right after next()");
      equal(player.state.playPending.get(), true, "state.playPending");
      await drawn();
      equal(onScreen(player), "lime", "on screen before the captions");
      await heard(player, "canplay");
      await drawn();
      equal(player.state.caption.get(), "late", "caption after the wait");
      equal(player.isPlaying(), true, "isPlaying() after the wait");
      equal(distinct(painted).replace("red,", ""), "lime", "painted");
      equal(events.join(), "itemchange,waiting,canplay", "events");
    `,
  },
  ...["pause", "stop"].map((method) => ({
    name: `${method}() while a switched composition waits for captions`,
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const slow = () => later(1000, { 0: "late" });
      player.playlist = [plain("red", { frames: 900 }), plain("lime", { frames: 900, captions: slow })];
      await prepared(player);
      player.play();
      await drawn();
      player.next();
      const events = record(player);
      player.${method}();
      equal(events.join(), "pause", "events right after");
      await heard(player, "canplay");
      await drawn();
      equal(player.isPlaying(), false, "isPlaying() after the wait");
      player.play();
      equal(events.join(), "pause,canplay,play", "events");
    `,
  })),
  {
    name: "leaving a composition that waits for captions",
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const slow = plain("lime", { frames: 900, captions: () => later(1000, { 0: "late" }) })();
      player.playlist = [plain("red", { frames: 900 }), slow];
      await prepared(player);
      player.play();
      await drawn();
      player.next();
      const events = record(player);
      player.previous();
      await drawn();
      equal(player.state.index.get(), 0, "place");
      equal(player.isPlaying(), true, "isPlaying()");
      equal(slow.isPlaying.get(), false, "the one that was left plays");
      await later(1200);
      equal(slow.frame.get(), 0, "frame of the one that was left");
      equal(events.join(), "canplay", "events");
      equal(player.state.caption.get(), "", "caption");
    `,
  },
  {
    name: "captions that fail while hidden",
    before: FRAMES,
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const errors = [];
      let runs = 0;
      player.addEventListener("error", (event) => {
        event.stopPropagation();
        errors.push(event.detail.index + event.detail.error.message);
      });
      const fail = async () => { runs++; throw new Error("offline"); };
      player.playlist = [plain("red"), plain("lime", { captions: fail })];
      await prepared(player);
      equal(runs + "," + errors.join(), "1,", "runs and errors before the switch");
      player.next();
      await drawn();
      equal(runs + "," + errors.join(), "2,1offline", "runs and errors after the switch");
    `,
  },
  // A module can bring its own core, from before compositions had words.
  {
    name: "an older composition plays without words",
    before: FRAMES,
    body: `<smoove-player controls captions announce-captions></smoove-player>`,
    test: `
      const { prototype } = window.Smoove.Composition;
      for (const name of ["warmUp", "_kmWarmUp", "_kmHasWords"]) delete prototype[name];
      const old = (color) => {
        const comp = plain(color)();
        for (const name of ["captions", "transcript", "maxWaitInSeconds"]) delete comp[name];
        return comp;
      };
      const player = document.querySelector("smoove-player");
      const events = record(player, ["itemchange", "captionchange"]);
      const withoutWords = (when) => {
        const button = player.querySelector("smoove-player-captions-button");
        equal(getComputedStyle(button).display, "none", "the captions button " + when);
        equal(player.querySelector(".smoove-player__transcript"), null, "the transcript " + when);
        equal(player.state.caption.get(), "", "the caption " + when);
      };
      const alone = old("red");
      player.composition = alone;
      player.setProps({ name: "Grace" });
      const ended = heard(player, "ended");
      player.play();
      await ended;
      withoutWords("on its own");
      equal(events.join(), "canplay,play,ended", "events on its own");

      events.length = 0;
      player.playlist = [() => old("lime"), () => old("blue")];
      await prepared(player);
      const listEnded = heard(player, "ended");
      player.play();
      await listEnded;
      withoutWords("in a list");
      equal(player.state.index.get(), 1, "the last index");
      equal(events.filter((type) => type !== "canplay").join(), "waiting,itemchange,play,itemchange,ended", "events in a list");
    `,
  },
  {
    name: "a removed player forgets the words",
    before: FRAMES,
    body: `<smoove-player captions announce-captions></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      let runs = 0;
      player.composition = makeCaptionComp({
        captions: () => (runs++, later(300, { 0: "late" })),
        transcript: "Hi.",
      });
      const events = record(player, ["captionchange"]);
      const elements = () => ["captions", "transcript", "announcer"]
        .map((name) => player.querySelectorAll(".smoove-player__" + name).length).join();
      equal(elements(), "1,1,1", "elements");
      player.remove();
      equal(elements(), "0,0,0", "elements after the removal");
      await later(500);
      equal(events.join(), "", "events after the removal");
      document.body.append(player);
      equal(elements(), "1,1,1", "elements after the return");
      equal(player.state.caption.get(), "late", "caption after the return");
      equal(events.join(), "captionchange,canplay", "events after the return");
      equal(runs, 1, "runs");
    `,
  },
  {
    name: "the captions button and key",
    before: FRAMES,
    body: `<smoove-player controls></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const el = player.querySelector("smoove-player-captions-button");
      const button = el.querySelector("button") ?? (await el.updateComplete, el.querySelector("button"));
      const state = async () => {
        await el.updateComplete;
        if (getComputedStyle(el).display === "none") return "hidden";
        return (button.ariaDisabled === "true" ? "off" : "on") + ":" + button.ariaPressed;
      };
      const press = (key, init) => player.dispatchEvent(new KeyboardEvent("keydown", { key, ...init }));
      const visible = () => player.state.captionsVisible.get();
      equal(el.previousElementSibling.localName + "," + el.nextElementSibling.localName,
        "smoove-player-space,smoove-player-loop-button", "place in the bar");
      player.composition = makeComp();
      equal(await state(), "hidden", "without captions");
      press("c");
      equal(visible(), false, "after c without captions");
      player.composition = makeCaptionComp();
      equal(await state(), "on:false", "with captions");
      equal(button.ariaLabel, "Captions", "label");
      button.click();
      equal(await state(), "on:true", "after a click");
      press("c");
      equal(visible(), false, "after c");
      press("C");
      equal(visible(), true, "after C");
      for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) press("c", init);
      equal(visible(), true, "after copying");
      player.setAttribute("no-keyboard", "");
      press("c");
      equal(visible(), true, "with no-keyboard");
      player.removeAttribute("no-keyboard");

      player.playlist = [plain("red", { captions: { 0: "one" } }), plain("lime")];
      await prepared(player);
      button.focus();
      player.next();
      equal(await state(), "off:true", "a composition of the list without captions");
      equal(document.activeElement, button, "focus");
      button.click();
      equal(visible(), true, "after a click on the disabled button");
      player.composition = makeComp();
      equal(await state(), "hidden", "after the list ended");
    `,
  },
  // Chrome uses the CSS of the canvas element for the text on it, but not for measuring.
  ...["body", "*"].map((selector) => ({
    name: `the page's text CSS on ${selector} doesn't change the composition`,
    before: FRAMES,
    body: `
      <style>
        ${selector} {
          letter-spacing: 2px !important;
          word-spacing: 10px !important;
          direction: rtl !important;
          font-feature-settings: "kern" 0 !important;
          font-variant-numeric: tabular-nums !important;
        }
      </style>
      <smoove-player style="display: block; width: 600px; height: 90px">
        <span id="overlay">Overlay</span>
      </smoove-player>
    `,
    test: `
      const player = document.querySelector("smoove-player");
      const [single, first, second] = [{}, { letterSpacing: 3, text: "mini film" }, {}].map(makeTextComp);
      const check = (made, what) => {
        const { left, right } = ink(made.text);
        const end = 20 + made.text.width() - made.spacing;
        equal(Math.abs(left - 20) <= 3 && Math.abs(right - end) <= 3, true,
          what + " is drawn from " + left + " to " + right + ", measured from 20 to " + end);
        // Drawn by hand, so nothing sets a direction for it.
        equal(ink(made.shape).left >= 299, true, what + ": the shape starts at " + ink(made.shape).left);
      };
      player.composition = single.comp;
      await drawn();
      check(single, "a single composition");
      player.playlist = [() => first.comp, () => second.comp];
      await prepared(player);
      check(first, "text with its own letterSpacing");
      check(second, "a prepared composition");
      player.next();
      await drawn();
      check(second, "a prepared composition on screen");
      equal(getComputedStyle(overlay).letterSpacing, "2px", "letter-spacing of the page's overlay");
    `,
  })),
  {
    // 375 CSS pixels at a pixel ratio of 3, not the composition's 1280 times 3.
    // Read right away: the player sizes the canvas when it gets a composition, and
    // waiting for an animation frame can hang on Linux.
    name: "draws at its displayed size",
    body: `
      <div style="width: 375px">
        <smoove-player style="display: block; aspect-ratio: 16/9"></smoove-player>
      </div>
    `,
    test: `
      document.querySelector("smoove-player").composition = makeComp();
      const { width } = document.querySelector("smoove-player canvas");
      equal(Math.abs(width - 1125) <= 2, true, "canvas is " + width + " pixels wide, close to 1125");
    `,
  },
];

/** A composition in a module, for `src` and playlists. */
const MODULE = `
const { Composition, Rect, Sequence } = window.Smoove;
const comp = new Composition({ id: "module", width: 320, height: 180, fps: 30, durationInFrames: 30 });
const seq = new Sequence();
comp.add(seq);
seq.add(new Rect({ width: 320, height: 180, fill: "black" }));
export default () => comp;
`;

const HELPERS = `
function equal(actual, expected, what) {
  if (actual !== expected) throw new Error(what + ": expected " + expected + ", got " + actual);
}
function makeComp() {
  const { Circle, Composition, Rect, Sequence } = window.Smoove;
  const comp = new Composition({
    id: "smoke", width: 1280, height: 720, fps: 30, durationInFrames: 90, loop: true,
  });
  const seq = new Sequence({ from: 0, durationInFrames: 90 });
  comp.add(seq);
  seq.add(new Rect({ width: 1280, height: 720, fill: "white" }));
  const ball = new Circle({ x: 0, y: 360, radius: 80, fill: "red" });
  seq.add(ball);
  seq.register((frame) => ball.x(frame * 10));
  return comp;
}
/** One second long, and it shows only an image. */
function makeImageComp(src) {
  const { Composition, Image, Sequence } = window.Smoove;
  const comp = new Composition({
    id: "image", width: 320, height: 180, fps: 30, durationInFrames: 30,
  });
  const seq = new Sequence({ from: 0, durationInFrames: 30 });
  const image = new Image({ src, width: 320, height: 180 });
  seq.add(image);
  comp.add(seq);
  return { comp, image };
}
/** A function for a playlist: ten frames of one color, the last one yellow. */
function plain(color, options = {}) {
  const { Composition, Rect, Sequence } = window.Smoove;
  const { frames = 10, width = 320, height = 180, ...rest } = options;
  return () => {
    const comp = new Composition({
      id: color, width, height, fps: 60, durationInFrames: frames, ...rest,
    });
    const seq = new Sequence();
    const rect = new Rect({ width, height, fill: color });
    comp.add(seq);
    seq.add(rect);
    seq.register((frame) => rect.fill(frame === frames - 1 ? "yellow" : color));
    return comp;
  };
}
/**
 * A line of text, and in a layer of its own a shape that draws text itself.
 * \`spacing\` is what the measured width has after the last letter.
 */
function makeTextComp(options) {
  const { Composition, Sequence, Text } = window.Smoove;
  const comp = new Composition({ id: "text", width: 600, height: 90, fps: 30, durationInFrames: 30 });
  const text = new Text({
    x: 20, y: 20, text: "AVA asked 1112 of us", fontSize: 24, fontFamily: "Arial", fill: "black", ...options,
  });
  const shape = new window.SmooveKonva.Shape({
    x: 300,
    y: 60,
    sceneFunc: ({ _context: ctx }) => {
      ctx.font = "24px Arial";
      ctx.fillText("by hand", 0, 0);
    },
  });
  for (const node of [text, shape]) {
    const seq = new Sequence();
    seq.add(node);
    comp.add(seq);
  }
  return { comp, text, shape, spacing: options.letterSpacing ?? 0 };
}
/** Where the pixels of \`node\`'s layer start and end, in composition pixels. */
function ink(node) {
  const { _canvas: canvas, pixelRatio } = node.getLayer().getCanvas();
  const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  let left = Infinity;
  let right = -Infinity;
  for (let i = 3; i < data.length; i += 4) {
    if (!data[i]) continue;
    const x = ((i - 3) / 4) % canvas.width;
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
  }
  return { left: left / pixelRatio, right: right / pixelRatio };
}
/** Half a second of black with captions, unless \`options\` says otherwise. */
const makeCaptionComp = (options) =>
  plain("black", { frames: 30, captions: { 0: "one", 10: "two", 20: "" }, ...options })();
/** \`value\` after \`ms\`. */
const later = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms));
/** Until what is scheduled for the next animation frame is on screen. */
const drawn = () => new Promise((resolve) => setTimeout(resolve, 50));
/** Until the player has drawn the current composition and the next one. */
async function prepared(player) {
  const near = () => {
    const { index, count } = player.state;
    if (index.get() < 0) return false;
    const boxes = player.querySelectorAll(".smoove-player__canvas:has(canvas)").length;
    const next = index.get() + 1 < count.get() || player.loop;
    return boxes === (next ? 2 : 1) && !player.state.buffering.get();
  };
  do await new Promise((resolve) => setTimeout(resolve, 60)); while (!near());
}
/** The list without repeats next to each other. */
function distinct(list) {
  return list.filter((item, i) => item !== list[i - 1]).join();
}
/** The names of the loading and playback events the player sends, as they come. */
function record(player, more = []) {
  const events = [];
  for (const type of ["waiting", "canplay", "play", "pause", "ended", "error", ...more]) {
    player.addEventListener(type, () => events.push(type));
  }
  return events;
}
function heard(player, type) {
  return new Promise((resolve) => player.addEventListener(type, resolve, { once: true }));
}
/** Returns a function that makes \`element\` the fullscreen one in \`root\`. */
function fakeFullscreen(root) {
  let current = null;
  Object.defineProperty(root, "fullscreenElement", { configurable: true, get: () => current });
  return (element) => {
    current = element;
    document.dispatchEvent(new Event("fullscreenchange"));
  };
}
`;

const html = ({ before = "", body, test }) => `<!doctype html>
<div id="result">the page did not finish</div>
<script>
const report = (error) => {
  document.getElementById("result").textContent = error?.message ?? String(error);
  window.failed = true;
};
addEventListener("error", (e) => report(e.error ?? e.message));
addEventListener("unhandledrejection", (e) => report(e.reason));
</script>
<script>${before}</script>
${body}
<script type="module">
${HELPERS}
try {
  await import("/player.global.js");
  ${test}
  if (!window.failed) document.getElementById("result").textContent = "ok";
} catch (error) {
  report(error);
}
</script>
`;

/** Serve the player, and each entry of PAGES at its index. */
function serve(player) {
  const server = createServer((req, res) => {
    if (req.url === "/player.global.js") {
      res.writeHead(200, { "content-type": "text/javascript" }).end(player);
      return;
    }
    if (req.url === "/module.js") {
      res.writeHead(200, { "content-type": "text/javascript" }).end(MODULE);
      return;
    }
    if (req.url === "/slow.png") {
      setTimeout(() => res.writeHead(200, { "content-type": "image/png" }).end(PNG), 1500);
      return;
    }
    const page = PAGES[Number(req.url.slice(1))];
    if (!page) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html(page));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

const bundle = fileURLToPath(new URL("../packages/player/dist/player.global.js", import.meta.url));
if (!existsSync(bundle)) throw new Error("The player isn't built. Run `pnpm build` first.");

const chrome = findChrome();
const tmp = mkdtempSync(join(tmpdir(), "smoove-player-"));
const server = await serve(readFileSync(bundle));
let failed = false;
try {
  const { port } = server.address();
  // A few at a time: every page is a Chrome of its own.
  const queue = [...PAGES.keys()];
  const results = [];
  const worker = async () => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
      const url = `http://127.0.0.1:${port}/${i}`;
      results[i] = await runInChrome(chrome, url, join(tmp, `${i}`), [
        "--force-device-scale-factor=3",
      ]);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  for (const [i, { name }] of PAGES.entries()) {
    if (results[i] === "ok") {
      console.log(`✔ ${name}`);
    } else {
      failed = true;
      console.error(`✘ ${name}: ${results[i]}`);
    }
  }
} finally {
  server.close();
  server.closeAllConnections();
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
if (failed) process.exit(1);
