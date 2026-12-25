// Local browser drafts only; no API or external service is used.
import assert from "node:assert/strict";
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { useAutosave } from "../hooks/useAutosave";
import { parseBlogDraft, parseProjectDraft, parseExperienceDraft } from "../lib/admin-drafts";

const { JSDOM } = require("jsdom") as { JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis } };
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
globalThis.fetch = Object.assign(() => { throw new Error("Unexpected network request"); }, { preconnect: globalThis.fetch.preconnect });
const originalTimers = { setTimeout, clearTimeout, setInterval, clearInterval };
const timeouts = new Map<number, () => void>();
const intervals = new Map<number, () => void>();
let timerId = 0;
globalThis.setTimeout = ((callback: () => void) => { const id = ++timerId; timeouts.set(id, callback); return id; }) as unknown as typeof setTimeout;
globalThis.clearTimeout = ((id: number) => { timeouts.delete(id); }) as unknown as typeof clearTimeout;
globalThis.setInterval = ((callback: () => void) => { const id = ++timerId; intervals.set(id, callback); return id; }) as unknown as typeof setInterval;
globalThis.clearInterval = ((id: number) => { intervals.delete(id); }) as unknown as typeof clearInterval;
type Draft = { title: string };
const parseDraft = (value: unknown): Draft | null => value !== null && typeof value === "object" && "title" in value && typeof value.title === "string" ? { title: value.title } : null;
let value: ReturnType<typeof useAutosave<Draft>> | null = null;
function Probe() { const current = useAutosave<Draft>({ key: "fixture", parseDraft }); useEffect(() => { value = current; }, [current]); return null; }
const current = () => { assert.ok(value); return value; };
const container = document.getElementById("root"); assert.ok(container);
let root = createRoot(container);
const storageKey = "admin_autosave_fixture";
const tick = async () => { await act(() => { for (const callback of [...timeouts.values()]) callback(); timeouts.clear(); for (const callback of [...intervals.values()]) callback(); }); };
const mount = async (raw: string | null) => { await act(() => { root.unmount(); }); root = createRoot(container); if (raw === null) localStorage.removeItem(storageKey); else localStorage.setItem(storageKey, raw); await act(() => { root.render(createElement(Probe)); }); };
let passed = 0;
const pass = (name: string) => { passed++; console.log("PASS", name); };
try {
  const saved = JSON.stringify({ title: "Unopened draft" });
  await mount(saved);
  assert.equal(current().hasDraft, true);
  await act(() => { current().trackChanges({ title: "Initial form" }); });
  await tick();
  assert.equal(localStorage.getItem(storageKey), saved);
  await act(() => { root.unmount(); });
  assert.equal(localStorage.getItem(storageKey), saved);
  root = createRoot(container);
  pass("Unopened draft survives autosave and leaving the editor");

  await mount(saved);
  await act(() => { assert.deepEqual(current().loadDraft(), { title: "Unopened draft" }); current().trackChanges({ title: "Edited after restore" }); current().saveNow(); });
  assert.deepEqual(JSON.parse(localStorage.getItem(storageKey) ?? "null"), { title: "Edited after restore" });
  assert.equal(current().error, null);
  assert.equal(timeouts.size, 0);
  pass("A restored draft can be edited and saved");

  let writes = 0;
  const originalSetItem = dom.window.Storage.prototype.setItem;
  dom.window.Storage.prototype.setItem = function (...args: Parameters<Storage["setItem"]>) { writes++; originalSetItem.apply(this, args); };
  try { await act(() => { current().saveNow(); }); await tick(); } finally { dom.window.Storage.prototype.setItem = originalSetItem; }
  assert.equal(writes, 0);
  assert.equal(current().isDirty, false);
  pass("Unchanged drafts are not rewritten or marked dirty after save");

  await mount(null);
  await act(() => { current().trackChanges({ title: "Keep this" }); });
  const savedSetItem = dom.window.Storage.prototype.setItem;
  dom.window.Storage.prototype.setItem = () => { throw new Error("Storage full"); };
  try {
    await act(() => { current().saveNow(); });
    assert.ok(current().error);
    assert.equal(current().isDirty, true);
    assert.equal(current().lastSaved, null);
  } finally { dom.window.Storage.prototype.setItem = savedSetItem; }
  await act(() => { current().saveNow(); });
  assert.equal(current().error, null);
  assert.equal(current().isDirty, false);
  assert.deepEqual(JSON.parse(localStorage.getItem(storageKey) ?? "null"), { title: "Keep this" });
  pass("Storage failure stays dirty and a later save can recover");

  for (const raw of ["{", "null", JSON.stringify({ title: 4 })]) {
    await mount(raw);
    await act(() => { assert.equal(current().loadDraft(), null); current().trackChanges({ title: "Do not overwrite" }); });
    assert.ok(current().error);
    await tick();
    assert.equal(localStorage.getItem(storageKey), raw);
  }
  pass("Broken drafts stay stored and cannot enter the form");

  await mount(saved);
  const savedRemoveItem = dom.window.Storage.prototype.removeItem;
  dom.window.Storage.prototype.removeItem = () => { throw new Error("Storage blocked"); };
  try { await act(() => { current().discardDraft(); current().trackChanges({ title: "New form" }); }); } finally { dom.window.Storage.prototype.removeItem = savedRemoveItem; }
  assert.ok(current().error);
  await tick();
  assert.equal(localStorage.getItem(storageKey), saved);
  pass("Failed discard preserves the existing recovery guard");

  await act(() => { current().discardDraft(); });
  assert.equal(localStorage.getItem(storageKey), null);
  await tick();
  assert.equal(localStorage.getItem(storageKey), null);
  await act(() => { current().trackChanges({ title: "New edit" }); });
  assert.ok(timeouts.size > 0);
  await act(() => { root.unmount(); });
  assert.equal(timeouts.size, 0);
  assert.equal(intervals.size, 0);
  assert.deepEqual(JSON.parse(localStorage.getItem(storageKey) ?? "null"), { title: "New edit" });
  root = createRoot(container);
  pass("Successful discard stops stale saves and leaving saves the latest new edit");
  const common = { title: "", slug: "", content: "<p>Keep HTML</p>", featuredImage: "" };
  const blog = { ...common, excerpt: "", published: false, seoTitle: "", seoDescription: "", readingTime: "" };
  assert.equal(parseBlogDraft(blog)?.contentFormat, "markdown");
  assert.equal(parseBlogDraft({ ...blog, contentFormat: "html" })?.content, common.content);
  assert.equal(parseBlogDraft({ ...blog, published: "yes" }), null);
  assert.equal(parseProjectDraft({ ...common, status: "Live", featured: false, show: true, liveUrl: "", stagingUrl: "", githubUrl: "", videos: "", date: "unfinished", categoryIds: [4] }), null);
  assert.equal(parseExperienceDraft({ title: "", slug: "", company: "", role: "", location: "", startDate: "unfinished", endDate: "", content: "", skillsList: null, skillInput: "", logo: "" }), null);
  pass("Editor parsers preserve unfinished text and reject wrong field types");
} finally { await act(() => { root.unmount(); }); Object.assign(globalThis, originalTimers); }
console.log(`${passed} offline autosave checks passed`);
