// Actual component with a synthetic player; no YouTube or outside requests.
import assert from "node:assert/strict";
import { mock } from "bun:test";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

let awards = 0;
mock.module("@/contexts/EasterEggContext", () => ({ useEasterEggs: () => ({ warmEgg: () => {}, completeEgg: (id: string) => { assert.equal(id, "never_gonna"); awards++; }, isCompleted: () => false }) }));
const { default: RickrollPlayer } = await import("../components/easter-eggs/RickrollPlayer");
const { JSDOM } = require("jsdom") as { JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis } };
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
globalThis.fetch = Object.assign(() => { throw new Error("Unexpected network request"); }, { preconnect: globalThis.fetch.preconnect });
let clock = 0;
let hidden = false;
Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
const savedNow = Object.getOwnPropertyDescriptor(performance, "now");
Object.defineProperty(performance, "now", { configurable: true, value: () => clock });
const originalIntervals = { setInterval, clearInterval };
const intervals = new Map<number, () => void>();
let nextTimer = 0;
globalThis.setInterval = ((callback: () => void) => { const id = ++nextTimer; intervals.set(id, callback); return id; }) as unknown as typeof setInterval;
globalThis.clearInterval = ((id: number) => { intervals.delete(id); }) as unknown as typeof clearInterval;
type Events = { onReady: () => void; onStateChange: (event: { data: number }) => void; onError?: (event: { data: number }) => void };
const players: FakePlayer[] = [];
class FakePlayer {
  time = 0; duration = 12; rate = 1; state = 1; destroyed = false;
  events: Events;
  frame: HTMLIFrameElement;
  constructor(element: HTMLElement, options: { events: Events }) {
    this.events = options.events; this.frame = document.createElement("iframe");
    element.replaceWith(this.frame); players.push(this);
  }
  getCurrentTime() { return this.time; }
  getDuration() { return this.duration; }
  getPlaybackRate() { return this.rate; }
  getPlayerState() { return this.state; }
  destroy() { this.destroyed = true; this.frame.remove(); }
}
Object.assign(window, { YT: { Player: FakePlayer, PlayerState: { PLAYING: 1, ENDED: 0, PAUSED: 2, BUFFERING: 3 } } });
const container = document.getElementById("root"); assert.ok(container);
let root = createRoot(container);
const player = () => { const current = players.at(-1); assert.ok(current); return current; };
const mount = async () => { await act(() => { root.unmount(); }); root = createRoot(container); clock = 0; hidden = false; awards = 0; await act(() => { root.render(createElement(RickrollPlayer)); }); };
const state = async (data: number) => { await act(() => { player().state = data; player().events.onStateChange({ data }); }); };
const tick = async (time: number, seconds = 2) => { await act(() => { clock += seconds * 1000; player().time = time; for (const callback of [...intervals.values()]) callback(); }); };
const ended = async (time: number, seconds = 2) => { clock += seconds * 1000; player().time = time; await state(0); };
let passed = 0;
const pass = (name: string) => { passed++; console.log("PASS", name); };
try {
  await mount();
  assert.match(container.textContent ?? "", /Loading video/);
  await act(() => player().events.onReady());
  assert.doesNotMatch(container.textContent ?? "", /Loading video/);
  pass("Loading ends when the iframe is actually ready");

  await state(1);
  for (const time of [2, 4, 6, 8, 10]) await tick(time);
  assert.equal(awards, 0);
  await ended(12);
  assert.equal(awards, 1);
  assert.ok(container.textContent?.includes("Video complete"));
  await state(0); assert.equal(awards, 1);
  await state(1); await ended(12); assert.equal(awards, 1);
  pass("Full visible playback awards only at the actual end and only once");

  await mount(); await state(1);
  for (let loop = 0; loop < 5; loop++) { await tick(2); await tick(4); await tick(0); }
  await ended(12);
  assert.equal(awards, 0);
  pass("Repeated early segments do not replace watching the missing tail");

  await mount(); await state(1); await tick(2); await tick(10); await ended(12);
  assert.equal(awards, 0);
  pass("Seeking past an unseen section cannot complete the video");

  await mount(); hidden = true; await state(1);
  assert.equal(intervals.size, 0);
  player().time = 12; await state(0); assert.equal(awards, 0);
  pass("Hidden playing and ended events do not count progress");

  await mount(); await state(1); await tick(2);
  hidden = true; await act(() => { document.dispatchEvent(new dom.window.Event("visibilitychange")); });
  assert.equal(intervals.size, 0);
  player().time = 10; clock += 8000; hidden = false;
  await act(() => { document.dispatchEvent(new dom.window.Event("visibilitychange")); });
  await ended(12); assert.equal(awards, 0);
  pass("Hidden playback is not credited when the page becomes visible");

  for (const duration of [0, Number.NaN, Number.POSITIVE_INFINITY]) {
    await mount(); player().duration = duration; await state(1); await tick(2); await ended(12); assert.equal(awards, 0);
  }
  pass("Unknown or invalid duration never awards completion");

  await mount(); player().rate = 2; await state(1); await tick(4); await tick(8); await ended(12);
  assert.equal(awards, 0);
  pass("Faster playback does not count as a full watch");

  await mount(); player().rate = Number.NaN; await state(1); await tick(2); await ended(12);
  assert.equal(awards, 0);
  await mount(); await state(1); await tick(10, 20); await ended(12);
  assert.equal(awards, 0);
  pass("Invalid speed and a long unsampled gap do not invent a full watch");

  await mount(); await state(1);
  const failedPlayer = player();
  await act(() => { failedPlayer.events.onError?.({ data: 100 }); });
  assert.ok(container.querySelector('[role="alert"]'));
  const retryButton = [...container.querySelectorAll("button")].find((button) => button.textContent === "Retry video");
  assert.ok(retryButton);
  await act(() => { retryButton.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
  assert.equal(failedPlayer.destroyed, true);
  assert.notEqual(player(), failedPlayer);
  assert.equal(player().frame.isConnected, true);
  pass("Player failure shows an error and retry mounts a connected replacement");

  await act(() => { failedPlayer.events.onReady(); failedPlayer.events.onStateChange({data: 1}); });
  assert.match(container.textContent ?? "", /Loading video/);
  assert.equal(intervals.size, 0);

  await mount(); await state(1);
  for (const time of [2, 4, 6, 8, 10]) await tick(time);
  clock += 1500;
  player().time = 11.5;
  await state(2);
  assert.equal(awards, 0);
  await state(1);
  await ended(12, 0.5);
  assert.equal(awards, 1);
  pass("Pause preserves the last segment but only the end awards it");

  await mount(); await state(1); const oldPlayer = player();
  await act(() => { root.unmount(); });
  assert.equal(oldPlayer.destroyed, true); assert.equal(intervals.size, 0);
  await act(() => { oldPlayer.events.onStateChange({ data: 1 }); oldPlayer.events.onStateChange({ data: 0 }); });
  assert.equal(intervals.size, 0); assert.equal(awards, 0);
  root = createRoot(container);
  pass("Destroy and late callbacks cannot restart polling after leaving");

  let priorReadyCalls = 0;
  const priorReady = () => { priorReadyCalls++; };
  Object.assign(window, { YT: undefined, onYouTubeIframeAPIReady: priorReady });
  await mount();
  const ready = window.onYouTubeIframeAPIReady; assert.ok(ready);
  assert.notEqual(ready, priorReady);
  Object.assign(window, { YT: { Player: FakePlayer, PlayerState: { PLAYING: 1, ENDED: 0, PAUSED: 2, BUFFERING: 3 } } });
  await act(() => { ready(); });
  assert.equal(priorReadyCalls, 1);
  const count = players.length;
  await act(() => { root.unmount(); });
  assert.equal(window.onYouTubeIframeAPIReady, priorReady);
  await act(() => { ready(); });
  assert.equal(priorReadyCalls, 1); assert.equal(players.length, count);
  root = createRoot(container);
  pass("API ready callback preserves its owner and ignores replies after cleanup");
} finally {
  await act(() => { root.unmount(); }); Object.assign(globalThis, originalIntervals);
  if (savedNow) Object.defineProperty(performance, "now", savedNow); else Reflect.deleteProperty(performance, "now");
}
console.log(`${passed} offline video checks passed`);
