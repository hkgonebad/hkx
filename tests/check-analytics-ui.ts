// Actual analytics hook with fake fetch and CSV helper; no outside calls.
import assert from "node:assert/strict";
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { useAnalytics } from "../hooks/useAnalytics";
import { csvCell } from "../lib/analytics-csv";
import { canTrackAnalytics, filterAnalyticsEvent, saveAnalyticsConsent } from "../lib/analytics-consent";
import { trackEvent } from "../lib/analytics";
const { JSDOM } = require("jsdom") as { JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis } };
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Event: dom.window.Event, IS_REACT_ACT_ENVIRONMENT: true });
Object.assign(globalThis, { sessionStorage: dom.window.sessionStorage });
Object.defineProperty(globalThis, "navigator", { configurable: true, value: dom.window.navigator });
const container = document.getElementById("root"); assert.ok(container);
const root = createRoot(container);
type Pending = { url: string; signal: AbortSignal; resolve: (response: Response) => void };
const requests: Pending[] = [];
globalThis.fetch = Object.assign((input: RequestInfo | URL, init: RequestInit = {}) => new Promise<Response>((resolve) => {
  assert.ok(String(input).startsWith("/api/analytics/dashboard")); assert.ok(init.signal);
  requests.push({ url: String(input), signal: init.signal, resolve });
}), { preconnect: globalThis.fetch.preconnect });
let value: ReturnType<typeof useAnalytics> | undefined;
function Probe() {
  const current = useAnalytics();
  const { fetchAnalytics, cancelAnalyticsFetch } = current;
  useEffect(() => { value = current; }, [current]);
  useEffect(() => { void fetchAnalytics(); return cancelAnalyticsFetch; }, [fetchAnalytics, cancelAnalyticsFetch]);
  return null;
}
const api = () => { assert.ok(value); return value; };
const payload = (total = 602) => ({
  events: [{ id: "fixture", sessionId: "fixture", eventType: "wa_session_started", eventData: {}, deviceType: "desktop", browser: "Chrome", os: "Windows", pageUrl: "/", createdAt: "2026-09-01T00:00:00Z" }],
  summary: { totalEvents: total, pageViews: 0, chatStarted: 0, chatSessions: 7, messagesSent: 0, experienceClicks: 0, waSessions: total, waAiVerdicts: 0, uniqueSessions: total, deviceBreakdown: { desktop: total, mobile: 0, tablet: 0, unknown: 0 }, browserBreakdown: { Chrome: total } },
  timeline: [{ date: "2026-09-01", count: total }], eventTypes: [{ name: "Wa Session Started", value: total }], eventsTruncated: true,
});
let passed = 0;
const check = async (name: string, run: () => void | Promise<void>) => { await run(); passed++; console.log("PASS", name); };
try {
  await act(() => root.render(createElement(Probe)));
  await check("Charts and summaries use exact server aggregates", async () => {
    const pending = requests.shift(); assert.ok(pending);
    await act(async () => pending.resolve(Response.json(payload())));
    assert.equal(api().summary?.totalEvents, 602); assert.equal(api().summary?.chatSessions, 7); assert.equal(api().events.length, 1);
    assert.equal(api().getEventTimelineData()[0]?.count, 602); assert.equal(api().getEventTypesData()[0]?.value, 602); assert.equal(api().loading, false);
  });
  await check("Selected days become local inclusive/exclusive UTC instants", async () => {
    await act(() => api().setDateRange({ from: new Date(2026, 8, 1, 15), to: new Date(2026, 8, 2, 15) }));
    assert.equal(api().summary, null); assert.equal(api().loading, true);
    const pending = requests.shift(); assert.ok(pending);
    const query = new URL(pending.url, "http://localhost").searchParams;
    assert.equal(query.get("from"), new Date(2026, 8, 1).toISOString()); assert.equal(query.get("to"), new Date(2026, 8, 3).toISOString());
    await act(async () => pending.resolve(Response.json(payload(10)))); assert.equal(api().summary?.totalEvents, 10);
  });
  await check("Late range replies cannot replace current data or loading", async () => {
    await act(() => api().setDateRange({ from: new Date(2026, 8, 4), to: undefined }));
    const old = requests.shift(); assert.ok(old);
    await act(() => api().setDateRange({ from: new Date(2026, 8, 5), to: undefined }));
    const latest = requests.shift(); assert.ok(latest); assert.equal(old.signal.aborted, true);
    await act(async () => latest.resolve(Response.json(payload(20))));
    await act(async () => old.resolve(Response.json(payload(999)))); assert.equal(api().summary?.totalEvents, 20); assert.equal(api().loading, false);
  });
  await check("Malformed reply clears loading and permits retry", async () => {
    let refresh: Promise<void> | undefined;
    await act(() => { refresh = api().fetchAnalytics(); });
    const pending = requests.shift(); assert.ok(pending); const bad = payload(); Reflect.deleteProperty(bad.summary, "chatSessions");
    await act(async () => { pending.resolve(Response.json(bad)); await refresh; });
    assert.equal(api().summary, null); assert.equal(api().loading, false); assert.ok(api().error);
    await act(() => { refresh = api().fetchAnalytics(); }); const retry = requests.shift(); assert.ok(retry);
    await act(async () => { retry.resolve(Response.json(payload(30))); await refresh; }); assert.equal(api().summary?.totalEvents, 30); assert.equal(api().error, "");
  });
  await check("CSV escapes quotes/newlines and neutralizes formulas", () => {
    assert.equal(csvCell('hello,"world"\nnext'), '"hello,""world""\nnext"');
    for (const text of ["=1+1", "  =1+1", "+SUM(A1)", "-1+1", "@evil", "\tformula", "\rformula"]) assert.ok(csvCell(text).startsWith('"\''));
    assert.equal(csvCell(null), '""');
  });
  await check("Unmount aborts the active request and ignores a late reply", async () => {
    let refresh: Promise<void> | undefined; await act(() => { refresh = api().fetchAnalytics(); }); const pending = requests.shift(); assert.ok(pending);
    await act(() => root.unmount()); assert.equal(pending.signal.aborted, true);
    await act(async () => { pending.resolve(Response.json(payload())); await refresh; });
  });
  await check("Optional tracking needs consent and respects private routes and DNT", () => {
    assert.equal(canTrackAnalytics(), false); assert.equal(filterAnalyticsEvent({ url: "http://localhost/" }), null);
    assert.equal(saveAnalyticsConsent(true), true); assert.equal(canTrackAnalytics(), true);
    assert.deepEqual(filterAnalyticsEvent({ url: "http://localhost/projects?token=secret#private" }), { url: "http://localhost/projects" });
    for (const path of ["/admin", "/admin/contacts", "/analytics", "/api/analytics", "/chat/c/private-id"]) {
      assert.equal(canTrackAnalytics(path), false); assert.equal(filterAnalyticsEvent({ url: `http://localhost${path}` }), null);
    }
    dom.window.history.replaceState({}, "", "/admin"); assert.equal(filterAnalyticsEvent({ url: "http://localhost/projects" }), null);
    dom.window.history.replaceState({}, "", "/");
    Object.defineProperty(dom.window.navigator, "doNotTrack", { configurable: true, value: "1" }); assert.equal(canTrackAnalytics(), false);
    Object.defineProperty(dom.window.navigator, "doNotTrack", { configurable: true, value: "0" }); assert.equal(saveAnalyticsConsent(false), true);
    assert.equal(filterAnalyticsEvent({ url: "http://localhost/" }), null);
  });
  await check("Custom analytics creates no ID or request without consent", async () => {
    const sent: string[] = [];
    globalThis.fetch = Object.assign(async (_url: RequestInfo | URL, init?: RequestInit) => { sent.push(String(init?.body)); return Response.json({ success: true }); }, { preconnect: globalThis.fetch.preconnect });
    dom.window.sessionStorage.clear(); await trackEvent({ eventType: "page_view" });
    assert.equal(sent.length, 0); assert.equal(dom.window.sessionStorage.getItem("sessionId"), null);
    assert.equal(saveAnalyticsConsent(true), true); await trackEvent({ eventType: "page_view" }); assert.equal(sent.length, 1);
    const data = JSON.parse(sent[0] || "{}"); assert.equal(data.pageUrl, "/"); assert.equal("userAgent" in data, false); assert.equal("deviceType" in data, false);
    assert.equal(saveAnalyticsConsent(false), true); await trackEvent({ eventType: "page_view" }); assert.equal(sent.length, 1);
  });
  await check("Blocked preference storage fails closed", () => {
    const storage = dom.window.localStorage; const proto = Object.getPrototypeOf(storage); const get = proto.getItem; const set = proto.setItem;
    proto.getItem = () => { throw new Error("storage blocked"); }; proto.setItem = () => { throw new Error("storage blocked"); };
    try { assert.equal(canTrackAnalytics(), false); assert.equal(saveAnalyticsConsent(true), false); } finally { proto.getItem = get; proto.setItem = set; }
  });
  console.log(passed, "offline analytics UI checks passed");
} finally { await act(() => root.unmount()); }
