// Offline React checks using the DOM package already used by the sanitizer.
import assert from "node:assert/strict";
import { act, createElement, StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { useAdminApi } from "../hooks/useAdminApi";
import { useChatAdmin } from "../hooks/useChatAdmin";

const { JSDOM } = require("jsdom") as { JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis } };
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost:3000/" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement,
  EventTarget: dom.window.EventTarget, Event: dom.window.Event });
Object.assign(globalThis, { Element: dom.window.Element, Node: dom.window.Node, NodeFilter: dom.window.NodeFilter,
  MutationObserver: dom.window.MutationObserver, CustomEvent: dom.window.CustomEvent,
  HTMLInputElement: dom.window.HTMLInputElement, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) });
Object.defineProperty(globalThis, "navigator", { configurable: true, value: dom.window.navigator });
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const container = document.getElementById("root");
assert.ok(container);
let root = createRoot(container);
type Pending = { url: string; options: RequestInit; resolve: (response: Response) => void; reject: (error: unknown) => void };
const requests: Pending[] = [];
type ApiCall = ReturnType<ReturnType<typeof useAdminApi>["apiFetch"]>;
globalThis.fetch = Object.assign((input: RequestInfo | URL, options: RequestInit = {}) => new Promise<Response>((resolve, reject) => {
  assert.ok(String(input).startsWith("/api/admin/"), "Unexpected outside request");
  requests.push({ url: String(input), options, resolve, reject });
}), { preconnect: globalThis.fetch.preconnect });
const reply = (data: unknown, status = 200) => Response.json(data, { status });
let api: ReturnType<typeof useAdminApi> | null = null;
let chat: ReturnType<typeof useChatAdmin> | null = null;
const getApi = () => { assert.ok(api); return api; };
const getChat = () => { assert.ok(chat); return chat; };
function ApiProbe() { const value = useAdminApi(); useEffect(() => { api = value; }, [value]); return null; }
function ChatProbe() { const value = useChatAdmin(); useEffect(() => { chat = value; }, [value]); return null; }
let passed = 0;
async function check(name: string, run: () => Promise<void>) { await run(); passed++; console.log("PASS", name); }

try {
  await check("The calendar focuses the selected day and supports keyboard selection", async () => {
    const { Calendar } = await import("../components/ui/calendar");
    const selected = new Date(2026, 0, 14);
    let picked: Date | undefined;
    await act(() => {
      root.render(createElement(Calendar, {
        mode: "single", autoFocus: true, defaultMonth: selected, selected,
        onSelect: (day: Date | undefined) => { picked = day; },
      }));
    });
    const focused = () => dom.window.document.activeElement;
    assert.equal(focused()?.textContent, "14");
    await act(() => { focused()?.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
    assert.equal(focused()?.textContent, "15");
    await act(() => { (focused() as HTMLButtonElement).click(); });
    assert.equal(picked?.getTime(), new Date(2026, 0, 15).getTime());
  });
  await act(() => { root.render(createElement(StrictMode, null, createElement(ApiProbe))); });
  await check("Overlapping admin requests keep loading until both finish", async () => {
    let first: ApiCall | undefined;
    let second: typeof first;
    await act(() => { first = getApi().apiFetch("/api/admin/first"); second = getApi().apiFetch("/api/admin/second"); });
    assert.equal(getApi().loading, true);
    const a = requests.shift(); const b = requests.shift(); assert.ok(a && b);
    await act(async () => { a.resolve(reply({ ok: true })); await first; });
    assert.equal(getApi().loading, true);
    await act(async () => { b.resolve(reply({ ok: true })); await second; });
    assert.equal(getApi().loading, false);
  });
  await check("Headers survive and multipart requests keep the browser boundary", async () => {
    let result: ApiCall | undefined;
    await act(() => { result = getApi().apiFetch("/api/admin/media", { method: "POST", body: new FormData(), headers: new Headers({ "X-Fixture": "kept" }) }); });
    const pending = requests.shift(); assert.ok(pending);
    const headers = new Headers(pending.options.headers);
    assert.equal(headers.get("X-Fixture"), "kept"); assert.equal(headers.has("Content-Type"), false);
    assert.equal(pending.options.credentials, "same-origin");
    await act(async () => { pending.resolve(reply({ ok: true })); await result; });
  });
  await check("Intentional abort is cancelled without a connection error", async () => {
    const controller = new AbortController();
    let result: ApiCall | undefined;
    await act(() => { result = getApi().apiFetch("/api/admin/cancel", { signal: controller.signal }); });
    const pending = requests.shift(); assert.ok(pending);
    assert.equal(pending.options.signal, controller.signal);
    await act(async () => { controller.abort(); pending.reject(new DOMException("Cancelled", "AbortError")); const value = await result; assert.equal(value?.cancelled, true); assert.equal(value?.error, null); });
    assert.equal(getApi().loading, false);
  });
  await check("Already cancelled calls skip fetch and late replies stay cancelled", async () => {
    const stopped = new AbortController(); stopped.abort();
    const before = requests.length;
    await act(async () => { assert.equal((await getApi().apiFetch("/api/admin/pre-cancel", { signal: stopped.signal })).cancelled, true); });
    assert.equal(requests.length, before);
    const controller = new AbortController();
    let result: ApiCall | undefined;
    await act(() => { result = getApi().apiFetch("/api/admin/late", { signal: controller.signal }); });
    const pending = requests.shift(); assert.ok(pending);
    await act(async () => { controller.abort(); pending.resolve(reply({ stale: true })); const value = await result; assert.equal(value?.cancelled, true); assert.equal(value?.data, null); });
    assert.equal(getApi().loading, false);
  });
  await check("JSON defaults and native form bodies preserve tuple headers", async () => {
    for (const body of [JSON.stringify({ fixture: true }), new URLSearchParams({ fixture: "true" })]) {
      let result: ApiCall | undefined;
      await act(() => { result = getApi().apiFetch("/api/admin/body", { method: "POST", body, headers: [["X-Fixture", "tuple-kept"]] }); });
      const pending = requests.shift(); assert.ok(pending);
      const headers = new Headers(pending.options.headers);
      assert.equal(headers.get("X-Fixture"), "tuple-kept");
      assert.equal(headers.get("Content-Type"), typeof body === "string" ? "application/json" : null);
      await act(async () => { pending.resolve(reply({ ok: true })); await result; });
    }
  });
  await check("A broken success response does not report a saved change", async () => {
    let result: ApiCall | undefined;
    await act(() => { result = getApi().apiFetch("/api/admin/broken-response", { method: "PUT", body: "{}" }); });
    const pending = requests.shift(); assert.ok(pending);
    await act(async () => { pending.resolve(new Response("broken", { status: 200 })); const value = await result; assert.equal(value?.data, null); assert.ok(value?.error); assert.equal(value?.cancelled, false); });
  });
  await act(() => { root.unmount(); });
  root = createRoot(container);
  await act(() => { root.render(createElement(ChatProbe)); });
  const initial = requests.splice(0);
  await act(async () => { for (const pending of initial) pending.resolve(reply(pending.url.includes("chat-analytics") ? {} : { sessions: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 0 } })); });
  await check("An older chat page cannot replace the newer page", async () => {
    let first: Promise<void> | undefined; let second: Promise<void> | undefined;
    await act(() => { first = getChat().fetchSessions(2); second = getChat().fetchSessions(3); });
    const a = requests.shift(); const b = requests.shift(); assert.ok(a && b);
    await act(async () => { b.resolve(reply({ sessions: [], pagination: { page: 3, limit: 25, total: 100, totalPages: 4 } })); await second; });
    await act(async () => { a.resolve(reply({ sessions: [], pagination: { page: 2, limit: 25, total: 100, totalPages: 4 } })); await first; });
    assert.equal(getChat().pagination.page, 3);
    assert.equal(getChat().sessionsLoading, false);
  });
  await check("A closed chat ignores its late detail reply", async () => {
    let detail: Promise<void> | undefined;
    await act(() => { detail = getChat().fetchDetail("fixture-chat"); });
    const pending = requests.shift(); assert.ok(pending);
    await act(() => { getChat().closeSession(); });
    await act(async () => { pending.resolve(reply({ session: { id: "fixture-chat" }, messages: [], metrics: [] })); await detail; });
    assert.equal(getChat().selectedSessionId, null);
    assert.equal(getChat().selectedSession, null);
    assert.equal(getChat().detailLoading, false);
    assert.equal(getChat().detailError, null);
  });
  await check("Deleting an older chat preserves the newer dialog and page", async () => {
    let deleting: Promise<void> | undefined; let page: Promise<void> | undefined; let detail: Promise<void> | undefined;
    await act(() => { deleting = getChat().deleteSingle("chat-a"); page = getChat().fetchSessions(4); detail = getChat().fetchDetail("chat-b"); });
    const deletion = requests.shift(); const pageRead = requests.shift(); const detailRead = requests.shift(); assert.ok(deletion && pageRead && detailRead);
    await act(async () => { pageRead.resolve(reply({ sessions: [], pagination: { page: 4, limit: 25, total: 100, totalPages: 4 } })); detailRead.resolve(reply({ session: { id: "chat-b" }, messages: [], metrics: [] })); await Promise.all([page, detail]); });
    await act(async () => { deletion.resolve(reply({ deleted: 1 })); });
    const refreshes = requests.splice(0); assert.equal(refreshes.length, 2);
    assert.ok(refreshes.some((pending) => pending.url.includes("chats?page=4")));
    await act(async () => { for (const pending of refreshes) pending.resolve(reply(pending.url.includes("chat-analytics") ? {} : { sessions: [], pagination: { page: 4, limit: 25, total: 100, totalPages: 4 } })); await deleting; });
    assert.equal(getChat().selectedSessionId, "chat-b");
    assert.equal(getChat().selectedSession?.session.id, "chat-b");
    assert.equal(getChat().pagination.page, 4);
  });
  await check("Bulk delete completion preserves selections made afterward", async () => {
    let page: Promise<void> | undefined; let deleting: Promise<void> | undefined;
    await act(() => { page = getChat().fetchSessions(4); });
    const firstPage = requests.shift(); assert.ok(firstPage);
    await act(async () => { firstPage.resolve(reply({ sessions: [{ id: "chat-a" }], pagination: { page: 4, limit: 25, total: 100, totalPages: 5 } })); await page; });
    await act(() => { getChat().toggleAll(); });
    await act(() => { deleting = getChat().deleteSelected(); page = getChat().fetchSessions(5); });
    const deletion = requests.shift(); const newPage = requests.shift(); assert.ok(deletion && newPage);
    assert.deepEqual(JSON.parse(String(deletion.options.body)).ids, ["chat-a"]);
    await act(async () => { newPage.resolve(reply({ sessions: [{ id: "chat-b" }], pagination: { page: 5, limit: 25, total: 100, totalPages: 5 } })); await page; });
    await act(() => { getChat().toggleAll(); });
    await act(async () => { deletion.resolve(reply({ deleted: 1, requested: 1 })); });
    const refreshes = requests.splice(0); assert.equal(refreshes.length, 2);
    await act(async () => { for (const pending of refreshes) pending.resolve(reply(pending.url.includes("chat-analytics") ? {} : { sessions: [{ id: "chat-b" }], pagination: { page: 5, limit: 25, total: 100, totalPages: 5 } })); await deleting; });
    assert.deepEqual([...getChat().selected], ["chat-b"]);
    assert.equal(getChat().pagination.page, 5);
  });
  await check("Unconfirmed deletions keep the chat open", async () => {
    let deleting: Promise<void> | undefined;
    await act(() => { deleting = getChat().deleteSingle("chat-b"); });
    const single = requests.shift(); assert.ok(single);
    await act(async () => { single.resolve(reply({ deleted: 0 })); await deleting; });
    assert.equal(getChat().selectedSessionId, "chat-b");
    assert.ok(getChat().actionError); assert.equal(requests.length, 0);
    await act(() => { deleting = getChat().deleteSelected(); });
    const bulk = requests.shift(); assert.ok(bulk);
    await act(async () => { bulk.resolve(reply({ deleted: 0, requested: 1 })); await deleting; });
    assert.equal(getChat().selectedSessionId, "chat-b");
    assert.ok(getChat().actionError); assert.equal(requests.length, 0);
  });
  await check("Leaving the chat page aborts outstanding detail reads", async () => {
    let detail: Promise<void> | undefined;
    let deleting: Promise<void> | undefined;
    await act(() => { detail = getChat().fetchDetail("fixture-unmounted-chat"); deleting = getChat().deleteSingle("fixture-delete"); });
    const pending = requests.shift(); const deletion = requests.shift(); assert.ok(pending && deletion);
    await act(() => { root.unmount(); });
    assert.equal(pending.options.signal?.aborted, true);
    await act(async () => { pending.resolve(reply({ session: { id: "fixture-unmounted-chat" }, messages: [], metrics: [] })); deletion.resolve(reply({ deleted: 1 })); await Promise.all([detail, deleting]); });
    assert.equal(requests.length, 0, "An unmounted delete must not start new reads");
  });
  root = createRoot(container);
  const HealthPanel = (await import("../components/admin/AdminHealthPanel")).default;
  await act(() => { root.render(createElement(HealthPanel)); });
  await check("Health reads do not call AI and failed refresh removes stale health", async () => {
    const initial = requests.shift(); assert.ok(initial); assert.equal(initial.options.method || "GET", "GET");
    await act(async () => { initial.resolve(reply({ overall: "healthy", database: { status: "connected", tls: "verified" }, knowledge: { status: "ready", totalChunks: 1, currentModelChunks: 1, staleSourceChunks: 0, embeddingModel: "fixture" }, config: {}, provider: "fixture" })); });
    assert.equal(requests.length, 0);
    assert.ok(container.textContent?.includes("Overall: healthy"));
    const refresh = [...container.querySelectorAll("button")].find((button) => button.textContent === "Refresh"); assert.ok(refresh);
    await act(() => { refresh.click(); });
    const pending = requests.shift(); assert.ok(pending);
    await act(async () => { pending.resolve(reply({ error: "fixture health failure" }, 503)); });
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /fixture health failure/);
    assert.ok(!container.textContent?.includes("Overall: healthy"));
    await act(() => { refresh.click(); });
    const retry = requests.shift(); assert.ok(retry);
    await act(async () => { retry.resolve(reply({ overall: "healthy", database: { status: "connected", tls: "verified" }, knowledge: { status: "ready", totalChunks: 1, currentModelChunks: 1, staleSourceChunks: 0, embeddingModel: "fixture" }, config: {}, provider: "fixture" })); });
  });
  await check("AI health checks start once per click and stop on unmount", async () => {
    const button = [...container.querySelectorAll("button")].find((button) => button.textContent === "Check AI now"); assert.ok(button);
    await act(() => { button.click(); button.click(); });
    assert.equal(requests.length, 1);
    const pending = requests.shift(); assert.ok(pending); assert.equal(pending.options.method, "POST");
    await act(() => { root.unmount(); });
    assert.equal(pending.options.signal?.aborted, true);
    await act(async () => { pending.resolve(reply({ status: "healthy", provider: "fixture", checks: { chat: "ok", safety: "ok", embedding: "ok" } })); });
    assert.equal(requests.length, 0);
  });
  root = createRoot(container);
  const MediaPage = (await import("../app/(dashboard)/admin/media/page")).default;
  const files = [{ key: "uploads/fixture.txt", size: 12, lastModified: "2026-01-01T00:00:00Z", url: "https://fixture.test/fixture.txt" }];
  await act(() => { root.render(createElement(MediaPage)); });
  await check("Media load failures show an error instead of an empty bucket", async () => {
    const pending = requests.shift(); assert.ok(pending);
    await act(async () => { pending.resolve(reply({ error: "fixture load failure" }, 503)); });
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /fixture load failure/);
    assert.ok(!container.textContent?.includes("No files yet"));
    const retry = [...container.querySelectorAll("button")].find((button) => /Retry|Refresh/.test(button.textContent || ""));
    assert.ok(retry);
    await act(() => { retry.click(); });
    const refreshed = requests.shift(); assert.ok(refreshed);
    await act(async () => { refreshed.resolve(reply({ objects: files })); });
    assert.ok(container.querySelector('[aria-label="Delete uploads/fixture.txt"]'));
  });
  await check("A failed media delete keeps its file visible", async () => {
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Delete uploads/fixture.txt"]'); assert.ok(button);
    await act(() => { button.click(); });
    const confirmDelete = document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]'); assert.ok(confirmDelete);
    await act(() => { confirmDelete.click(); });
    const pending = requests.shift(); assert.ok(pending); assert.equal(pending.options.method, "DELETE");
    await act(async () => { pending.resolve(reply({ error: "fixture delete failure" }, 503)); });
    assert.match(document.querySelector('[role="alert"]')?.textContent || "", /fixture delete failure/);
    assert.ok(container.querySelector('[aria-label="Delete uploads/fixture.txt"]'));
    const cancel = document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-cancel"]'); assert.ok(cancel);
    await act(() => { cancel.click(); });
  });
  await check("Clipboard failure is shown", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("fixture clipboard failure"); } } });
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Copy URL for uploads/fixture.txt"]'); assert.ok(button);
    await act(async () => { button.click(); });
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /copy/i);
  });
  await check("Rejected media uploads show the failure", async () => {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]'); assert.ok(input);
    Object.defineProperty(input, "files", { configurable: true, value: [new File(["fixture"], "fixture.png", { type: "image/png" })] });
    await act(() => { input.dispatchEvent(new dom.window.Event("change", { bubbles: true })); input.dispatchEvent(new dom.window.Event("change", { bubbles: true })); });
    assert.equal(requests.length, 1, "Duplicate uploads share one request");
    const upload = requests.shift(); assert.ok(upload); assert.equal(upload.options.method, "POST");
    await act(async () => { upload.resolve(reply({ error: "fixture upload rejected" }, 400)); });
    for (const pending of requests.splice(0)) { assert.equal(pending.options.method || "GET", "GET"); await act(async () => { pending.resolve(reply({ objects: files })); }); }
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /fixture upload rejected/);
    assert.ok(container.querySelector('[aria-label="Delete uploads/fixture.txt"]'));
    await act(() => { input.dispatchEvent(new dom.window.Event("change", { bubbles: true })); });
    const invalid = requests.shift(); assert.ok(invalid);
    await act(async () => { invalid.resolve(reply({})); });
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /Upload failed/); assert.equal(requests.length, 0);
  });
  await act(() => { root.unmount(); });
  root = createRoot(container);
  const ResumePage = (await import("../app/(dashboard)/admin/resume/page")).default;
  await act(() => { root.render(createElement(ResumePage)); });
  await check("Resume read failures show unavailable and allow retry", async () => {
    const pending = requests.shift(); assert.ok(pending);
    await act(async () => { pending.resolve(reply({ error: "fixture resume read failure" }, 503)); });
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /fixture resume read failure/);
    assert.ok(container.textContent?.includes("Unavailable"));
    assert.ok(!container.textContent?.includes("Not uploaded"));
    const retry = [...container.querySelectorAll("button")].find((button) => button.textContent === "Retry"); assert.ok(retry);
    await act(() => { retry.click(); });
    const read = requests.shift(); assert.ok(read);
    await act(async () => { read.resolve(reply({ hasResume: true, file: null, publicRoleCount: 3, needsResolution: false })); });
    assert.match(container.textContent || "", /Public roles: 3/);
    assert.ok(container.textContent?.includes("Uploaded"));
  });
  await check("Resume deletion keeps cleanup warnings visible", async () => {
    const button = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("Delete Resume")); assert.ok(button);
    await act(() => { button.click(); });
    const confirmDelete = document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]'); assert.ok(confirmDelete);
    await act(() => { confirmDelete.click(); });
    const deletion = requests.shift(); assert.ok(deletion); assert.equal(deletion.options.method, "DELETE");
    await act(async () => { deletion.resolve(reply({ success: true, cleanupPending: true, message: "fixture cleanup pending" })); });
    const refresh = requests.shift(); assert.ok(refresh);
    await act(async () => { refresh.resolve(reply({ hasResume: false, file: null, publicRoleCount: 3, needsResolution: false })); });
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /fixture cleanup pending/);
    assert.ok(!container.textContent?.includes("File cleanup is complete"));
  });
  await check("Resume upload errors and leaving during upload do not claim success", async () => {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]'); assert.ok(input);
    Object.defineProperty(input, "files", { configurable: true, value: [new File(["%PDF-1.4 fixture"], "fixture.pdf", { type: "application/pdf" })] });
    await act(() => { input.dispatchEvent(new dom.window.Event("change", { bubbles: true })); });
    const upload = requests.shift(); assert.ok(upload); assert.equal(upload.options.method, "POST");
    assert.equal(new Headers(upload.options.headers).has("Content-Type"), false);
    await act(async () => { upload.resolve(reply({ error: "fixture resume upload failure" }, 400)); });
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /fixture resume upload failure/);
    await act(() => { input.dispatchEvent(new dom.window.Event("change", { bubbles: true })); });
    const late = requests.shift(); assert.ok(late);
    await act(() => { root.unmount(); });
    assert.equal(late.options.signal?.aborted, true);
    await act(async () => { late.resolve(reply({ cleanupPending: false })); });
    assert.equal(requests.length, 0, "Leaving during upload must not start new reads");
  });
  console.log(passed, "offline admin React checks passed. No outside services were called.");
} finally { await act(() => { root.unmount(); }); dom.window.close(); }
