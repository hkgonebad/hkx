// Synthetic game and browser only, with no outside requests.
import assert from "node:assert/strict";
import { mock } from "bun:test";
import { readFileSync } from "node:fs";
import { readSkin } from "@hkgonebad/pet/skin";
import skin from "../components/pet/robot.json";
import { petSpot } from "../components/pet/placement";
import { gestures, strokeMoves, splitLogo } from "../components/pet/motion";
import { letterStrokes } from "../components/pet/letters";
import {
  directionForPointer,
  portraitCell,
  turnProgress,
  updateTurn,
  type TurnState,
} from "../components/Intro/portrait";
import { StrictMode, act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { EGG_IDS } from "../lib/easter-eggs";
const { JSDOM } = require("jsdom");
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
const view = dom.window;
Object.assign(globalThis, {
  window: view,
  document: view.document,
  localStorage: view.localStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
  Event: view.Event,
  CustomEvent: view.CustomEvent,
});
const robot = readSkin(skin);
assert.deepEqual(
  robot.parts.map((part) => part.id),
  ["robot-head", "left-eye", "right-eye", "robot-body"]
);
const logo = readFileSync("public/img/logo-dark.svg", "utf8");
assert.match(logo, /viewBox="0 0 150 122"/);
for (const part of robot.parts.filter((item) => item.shape === "path")) {
  assert.match(String(part.attrs.d), /^M.+[zZ]$/);
}

const rig = document.createElementNS("http://www.w3.org/2000/svg", "svg");
rig.innerHTML =
  '<g data-bone="body"><path data-part="robot-body"/><g data-bone="head"><g data-bone="eyes"/><path data-part="robot-head"/></g></g>';
assert.equal(splitLogo(rig, "pet-")?.pieces.length, 7);
const bar = rig.querySelector("#pet-bar polygon")?.getAttribute("points");
assert.ok(bar);
for (const point of bar.split(" ")) {
  const [, y] = point.split(",").map(Number);
  assert.ok(y > 30 && y < 100, "The centre piece must stay inside the head");
}
const tricks = new Set<string>();
const logoPose = strokeMoves("arrive", "", 0).map((part) => part[0]);
for (let variant = 0; variant < 48; variant++) {
  const frames = strokeMoves("juggle", "", variant);
  assert.deepEqual(
    frames.map((part) => part[0]),
    logoPose
  );
  assert.deepEqual(
    frames.map((part) => part.at(-1)),
    logoPose
  );
  assert.ok(
    frames.every((part) => new Set(part).size >= 4),
    "Each piece should move and return"
  );
  assert.doesNotMatch(JSON.stringify(frames), /NaN|Infinity|scale\(0,0\)/);
  tricks.add(JSON.stringify(frames));
}
assert.ok(tricks.size >= 3);
console.log("PASS clean H bridge and spontaneous tuxedo juggling with all seven pieces");

const compass = ["right", "downright", "down", "downleft", "left", "upleft", "up", "upright"];
for (let i = 0; i < compass.length; i++) {
  const angle = (Math.PI * i) / 4;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  assert.equal(directionForPointer(x, y, (i + 7) % 8), i, "Clockwise");
  assert.equal(directionForPointer(x, y, (i + 1) % 8), i, "Counterclockwise");
  assert.equal(directionForPointer(x, y, (i + 4) % 8), i, "Fast reversal");
  assert.equal(portraitCell(i), compass[i]);
}
assert.equal(directionForPointer(1, 0.43, 0), 0, "Keep still around a boundary");
assert.equal(directionForPointer(1, -0.4, 7), 7, "Keep still across the wrap");
assert.equal(directionForPointer(1, 0.5, 0), 1, "Follow a real change of direction");
console.log("PASS Original portrait views, small wobble and fast sweeps");

const angleAt = (i: number) => {
  const angle = (Math.PI * i) / 16;
  return Math.atan2(Math.sin(angle), Math.cos(angle));
};
for (const direction of [-1, 1]) {
  let turn: TurnState | null = null;
  let slow: TurnState | null = null;
  for (let i = 0; i <= 128; i++) {
    const angle = angleAt(direction * i);
    turn = updateTurn(turn, angle, i * 25);
    slow = updateTurn(slow, angle, i * 33);
    assert.ok(Math.abs(turnProgress(turn) - (direction * i) / 128) < 1e-8);
    assert.ok(Math.abs(turnProgress(slow)) < 0.25, "Slow circles cannot build a streak");
  }
  assert.equal(turnProgress(turn), direction);
}
const startTurn = updateTurn(null, 0, 0);
const stepTurn = updateTurn(startTurn, 1, 100);
assert.equal(turnProgress(updateTurn(stepTurn, 0, 150)), 0, "Reversing cancels progress");
assert.equal(turnProgress(updateTurn(stepTurn, -1, 150)), 0, "Large jumps reset");
assert.equal(turnProgress(updateTurn(stepTurn, 1.2, 351)), 0, "Pausing resets");
const wobble = updateTurn(stepTurn, 0.92, 110);
assert.ok(turnProgress(wobble) > 0 && turnProgress(wobble) < turnProgress(stepTurn));
assert.equal(turnProgress(updateTurn(wobble, 0.84, 120)), 0, "Small steps still count as a reversal");
let delayed: TurnState | null = null;
for (let i = 0; i <= 128; i++) {
  const late = Math.max(0, Math.min(i - 64, 32));
  delayed = updateTurn(delayed, angleAt(i), i * 15 + late * 20);
}
assert.ok(Math.abs(turnProgress(delayed)) < 0.5, "Fast laps cannot pay for a slow third lap");
const poses = new Set<string>();
for (const move of gestures) {
  for (let variant = 0; variant < 48; variant++) {
    const frames = strokeMoves(move, "H", variant);
    assert.equal(frames.length, 7);
    assert.ok(frames.every((part) => part[0] === part.at(-1)));
    poses.add(JSON.stringify(frames));
  }
}
assert.ok(poses.size >= 200, String(poses.size));
const letters = new Set<string>();
for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
  const strokes = letterStrokes(letter);
  assert.ok(strokes.length > 0 && strokes.length <= 7, letter);
  const frame = JSON.stringify(strokeMoves("letter", letter, 0));
  assert.doesNotMatch(frame, /NaN|Infinity/);
  const toss = strokeMoves("juggle", letter, 0);
  assert.ok(toss.every((part) => part.length === 7 && part[0] === part[6] && part[0] !== part[1]));
  assert.deepEqual(
    toss.map((part) => part[3]),
    strokeMoves("letter", letter, 0).map((part) => part[1])
  );
  letters.add(frame);
}
assert.equal(letters.size, 26);
console.log("PASS Four fast laps in either direction, 26 letters and", poses.size, "distinct movement patterns");

const button = document.createElement("button");
button.getBoundingClientRect = () => new view.DOMRect(0, 0, 116, 116);
const composer = document.body.appendChild(document.createElement("div"));
composer.setAttribute("data-pet-obstacle", "");
composer.getBoundingClientRect = () => new view.DOMRect(0, 550, view.innerWidth, 218);
const start = petSpot(button, "right", 0);
assert.ok(start.y + 116 < 550);
assert.ok(petSpot(button, "right", 1).y < start.y);
assert.ok(petSpot(button, "left", 0).x < start.x);
const drop = { x: 171, y: 319 };
assert.deepEqual(petSpot(button, "left", 2, drop), drop);
assert.equal(petSpot(button, "left", 2, { x: 195, y: 630 }).y, start.y);
for (let i = 0; i < 8; i++) {
  assert.ok(petSpot(button, "right", i).y >= start.y - 1.2 * 116, "Keep walks near the last clear row");
}
const text = document.createElement("p");
Object.defineProperty(document, "elementsFromPoint", {
  configurable: true,
  value: (_x: number, y: number) => (y >= 368 ? [text] : []),
});
const beside = petSpot(button, "right", 0);
assert.ok(beside.y > 160 && beside.y + 116 <= 368, "Check the space beside the portrait before the header");
Reflect.deleteProperty(document, "elementsFromPoint");
composer.remove();
const badge = document.createElement("nextjs-portal");
const player = document.body.appendChild(document.createElement("div"));
player.setAttribute("data-pet-obstacle", "");
player.getBoundingClientRect = () => new view.DOMRect(256, 184, 768, 580);
const sidebar = document.body.appendChild(document.createElement("aside"));
sidebar.getBoundingClientRect = () => new view.DOMRect(0, 0, 256, view.innerHeight);
const nav = document.createElement("button");
Object.defineProperty(document, "elementsFromPoint", {
  configurable: true,
  value: (x: number, y: number) => (x < 256 ? [y > 680 ? badge : nav] : []),
});
const free = petSpot(button, "left", 0);
assert.ok(
  free.x >= 256 && free.x < view.innerWidth / 2 && free.y + 116 <= 184,
  "Stay on the requested side without covering navigation or the player"
);
const parked = petSpot(button, "right", 0, drop);
assert.equal(parked.y, drop.y, "Keep the chosen height when parking Robot over the sidebar");
assert.ok(parked.x + 116 <= 256, "Keep all of Robot clear of the video");
assert.deepEqual(petSpot(button, "right", 0, parked), parked, "A safe sidebar drop stays put");
sidebar.remove();
Reflect.deleteProperty(document, "elementsFromPoint");
player.remove();

const arrow = document.body.appendChild(document.createElement("div"));
arrow.setAttribute("data-pet-obstacle", "scrolltop");
for (const size of [80, 102.4, 116]) {
  button.getBoundingClientRect = () => new view.DOMRect(0, 0, size, size);
  const top = view.innerHeight - (size === 80 ? 80 : 120);
  arrow.getBoundingClientRect = () => new view.DOMRect(view.innerWidth - 80, top, 40, 40);
  const landed = petSpot(button, "right", 0);
  assert.ok(landed.onArrow && Math.abs(landed.y + size - top) < 0.01);
  assert.ok(Math.abs(landed.x + size / 2 - (view.innerWidth - 60)) <= 8);
  assert.deepEqual(petSpot(button, "right", 0), landed, "Settling after a scroll keeps the landing");
  assert.deepEqual(petSpot(button, "right", 0, drop), drop);
  assert.ok(!petSpot(button, "left", 0).onArrow);
  assert.ok(!petSpot(button, "right", 1).onArrow);
}
arrow.remove();
console.log("PASS Desktop and mobile arrow landings, parked positions and side changes");

let pathname = "/";
const routes: string[] = [];
mock.module("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: (href: string) => routes.push(href), prefetch: () => {} }),
}));
mock.module("next/image", () => ({ default: (props: object) => createElement("img", props) }));
mock.module("@/lib/analytics", () => ({ trackEvent: async () => {} }));
const found: string[] = [];
mock.module("sonner", () => ({ toast: { success: (message: string) => found.push(message) } }));
const { EasterEggProvider, VisitMarker, useEasterEggs } = await import("../contexts/EasterEggContext");
const PetTrick = (await import("../components/pet/PetTrick")).default;
const calls: string[] = [];
const awards = new Set<string>();
let failOnce = false;
const visits = new Set<string>();
globalThis.fetch = Object.assign(
  async (url: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(String(url), "/api/easter-eggs/complete");
    assert.equal(options.referrerPolicy, "origin");
    const body = JSON.parse(String(options.body ?? "{}"));
    calls.push(JSON.stringify(body));
    if (body.action === "visit") visits.add(body.route);
    if (body.action === "begin") return Response.json({ token: "fixture-only", letters: "ZAH" });
    if (body.action === "finish") {
      if (failOnce) {
        failOnce = false;
        return new Response(null, { status: 503 });
      }
      assert.equal(body.token, "fixture-only");
      if (body.eggId === "pet_trick") assert.equal(body.answer, "ZAH");
      if (body.eggId === "power_user") assert.equal(body.answer, "/help");
      awards.add(body.eggId);
    }
    return Response.json({
      routes: [...visits],
      claimedAt: null,
      completions: [...awards].map((eggId) => ({ eggId, completedAt: new Date().toISOString() })),
    });
  },
  { preconnect: globalThis.fetch.preconnect }
);

let value: ReturnType<typeof useEasterEggs> | null = null;
function Probe() {
  const current = useEasterEggs();
  useEffect(() => {
    value = current;
  }, [current]);
  return null;
}
const current = () => {
  assert.ok(value);
  return value;
};
const container = document.getElementById("root");
assert.ok(container);
const root = createRoot(container);
const settle = () => Bun.sleep(15);
const clues: string[] = [];
const onClue = (letters: string) => {
  clues.push(letters);
};
const render = (play = false) =>
  createElement(
    StrictMode,
    null,
    createElement(
      EasterEggProvider,
      null,
      createElement(Probe),
      createElement(VisitMarker, { route: "/", proof: "receipt" }),
      play && createElement(PetTrick, { onMood: () => {}, onClue })
    )
  );
try {
  localStorage.setItem(
    "portfolio_easter_eggs",
    JSON.stringify({
      eggs: Object.fromEntries(EGG_IDS.map((id) => [id, { completed: true }])),
      pendingEggs: EGG_IDS,
      rewardClaimed: true,
    })
  );
  await act(async () => {
    root.render(render());
  });
  assert.equal(current().completedCount, 0);
  assert.equal(current().state.rewardClaimed, false);
  assert.deepEqual(current().state.visitedRoutes, ["/"]);
  assert.equal(calls.length, 2, "Strict Mode must not start a second session or visit");
  assert.equal(found.length, 0);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw Error("blocked");
    },
  });
  failOnce = true;
  await act(async () => {
    current().completeEgg("power_user", "/help");
    current().completeEgg("power_user", "/help");
    await settle();
  });
  assert.equal(current().completedCount, 0);
  assert.ok(current().progressError);
  await act(async () => {
    await current().retryProgress();
  });
  assert.equal(current().completedCount, 1);
  assert.equal(found.length, 1);
  assert.ok(!current().progressError);
  awards.add("conversationalist");
  await act(async () => {
    current().completeEgg("conversationalist");
    await settle();
  });
  assert.equal(current().completedCount, 2);
  assert.ok(calls.every((call) => !/sessionId|completedAt|conversationalist|lets_connect/.test(call)));
  console.log("PASS Forged and blocked storage, retry, Strict Mode and confirmed chat");
  await act(async () => {
    root.render(render(true));
  });
  const keys = () =>
    [...container.querySelectorAll("button")].filter((button) => /^[A-Z]$/.test(button.textContent ?? ""));
  const tap = (name: string) =>
    act(async () => {
      const key = keys().find((b) => b.textContent === name);
      assert.ok(key);
      key.click();
      await settle();
    });
  assert.equal(keys().length, 26);
  assert.equal(new Set(keys().map((k) => k.textContent)).size, 26);
  assert.equal(calls.filter((c) => c.includes("pet_trick")).length, 1);
  assert.equal(clues.at(-1), "ZAH");
  const replay = [...container.querySelectorAll("button")].find((item) => item.textContent === "Replay clue");
  assert.ok(replay);
  await act(async () => {
    replay.click();
  });
  assert.deepEqual(clues.slice(-2), ["ZAH", "ZAH"]);
  assert.equal(calls.filter((c) => c.includes("pet_trick")).length, 1);
  await tap("X");
  assert.equal(clues.at(-1), "");
  assert.equal(current().completedCount, 2);
  for (const letter of "ZAH") await tap(letter);
  await act(async () => {
    for (let i = 0; i < 60 && !awards.has("pet_trick"); i++) await settle();
  });
  assert.equal(current().completedCount, 3);
  assert.match(container.textContent ?? "", /Play again/);
  console.log("PASS All 26 letters, incorrect order, one challenge per round and confirmed win");

  // Drive the real portrait with pointer samples outside its button, as on the homepage.
  Object.assign(view, { matchMedia: () => ({ matches: false }) });
  let draw: FrameRequestCallback | undefined;
  Object.assign(globalThis, {
    innerHeight: view.innerHeight,
    requestAnimationFrame: (run: FrameRequestCallback) => {
      draw = run;
      return 1;
    },
    cancelAnimationFrame: () => {
      draw = undefined;
    },
  });
  const ProfilePic = (await import("../components/Intro/ProfilePic")).default;
  const waves: number[] = [];
  await act(async () => {
    const picture = createElement(ProfilePic, { onTurn: (direction: number) => waves.push(direction) });
    root.render(createElement(EasterEggProvider, null, picture));
  });
  const portrait = container.querySelector("button");
  assert.ok(portrait);
  portrait.getBoundingClientRect = () => new view.DOMRect(106, 106, 188, 188);
  const shades = portrait.querySelector('img[src="/img/profile/thug.svg"]');
  assert.ok(shades);
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      portrait.dispatchEvent(new view.MouseEvent("click", { bubbles: true, detail: 1 }));
    });
    if (i === 0) {
      const leave = new view.MouseEvent("pointerout", { bubbles: true });
      Object.defineProperty(leave, "pointerType", { value: "touch" });
      await act(() => {
        portrait.dispatchEvent(leave);
      });
    }
    assert.ok(shades.classList.contains(i % 2 === 0 ? "opacity-100" : "opacity-0"));
  }
  const sprite = portrait.querySelector("span");
  assert.ok(sprite);
  assert.equal(portrait.querySelectorAll("span").length, 1);
  await act(async () => {
    const latest = new view.MouseEvent("pointermove", { clientX: 320, clientY: 200 });
    const first = new view.MouseEvent("pointermove", { clientX: 80, clientY: 200 });
    Object.defineProperty(latest, "getCoalescedEvents", { value: () => [first] });
    window.dispatchEvent(latest);
    draw?.(0);
  });
  assert.equal(sprite.dataset.pose, "right", "Paint the latest sample without a catch-up frame");
  await act(async () => {
    window.dispatchEvent(new view.MouseEvent("mousemove", { clientX: 80, clientY: 200 }));
    draw?.(0);
  });
  assert.equal(sprite.dataset.pose, "left", "Mouse-only input on a touch screen");
  await act(() => { window.dispatchEvent(new view.Event("blur")); });
  assert.equal(sprite.dataset.pose, "front");
  let time = 0;
  const lap = async (coalesced = false) => {
    const points: MouseEvent[] = [];
    for (let i = 0; i <= 32; i++) {
      const event = new view.MouseEvent("pointermove", {
        clientX: 200 + Math.round(120 * Math.cos(angleAt(i))),
        clientY: 200 + Math.round(120 * Math.sin(angleAt(i))),
      });
      time += 20;
      Object.defineProperty(event, "timeStamp", { value: time });
      points.push(event);
      if (!coalesced) window.dispatchEvent(event);
    }
    if (coalesced) {
      const last = points.at(-1);
      assert.ok(last);
      Object.defineProperty(last, "getCoalescedEvents", { value: () => points });
      window.dispatchEvent(last);
    }
    await act(async () => {
      draw?.(time);
    });
  };
  await lap();
  assert.deepEqual(waves, [1]);
  assert.deepEqual(routes, [], "One quick circle and mouse clicks must not open the video");
  await act(() => {
    document.dispatchEvent(new view.Event("scroll"));
  });
  for (let i = 0; i < 3; i++) await lap(i === 1);
  assert.deepEqual(routes, [], "Scrolling broke the streak");
  await lap();
  assert.deepEqual(routes, ["/rickroll"]);
  await act(async () => {
    for (let i = 0; i < 70 && !awards.has("rabbit_hole"); i++) await settle();
  });
  assert.ok(awards.has("cool_shades") && awards.has("rabbit_hole"));
  console.log("PASS Pixel shades, mouse clicks, scroll reset and a single four-lap redirect");
  await act(async () => {
    root.unmount();
  });
  pathname = "/admin";
  const admin = createRoot(container);
  const previous = calls.length;
  await act(async () => {
    admin.render(createElement(EasterEggProvider, null, createElement(Probe)));
  });
  assert.equal(calls.length, previous);
  await act(async () => {
    admin.unmount();
  });
} finally {
  view.close();
}
