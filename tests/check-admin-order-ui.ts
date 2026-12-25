// Actual admin components and dialog; fake requests and drag events only.
import assert from "node:assert/strict";
import { mock } from "bun:test";
import { act, createElement, Fragment, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { arrayMove } from "@dnd-kit/sortable";
import type { DragEndEvent } from "@dnd-kit/core";
import { FolderKanban } from "lucide-react";

const { JSDOM } = require("jsdom") as { JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis } };
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
const view = dom.window;
Object.assign(globalThis, { window: view, document: view.document, HTMLElement: view.HTMLElement,
  Element: view.Element, Node: view.Node, EventTarget: view.EventTarget, Event: view.Event, NodeFilter: view.NodeFilter, MutationObserver: view.MutationObserver,
  CustomEvent: view.CustomEvent, HTMLInputElement: view.HTMLInputElement,
  getComputedStyle: view.getComputedStyle.bind(view), IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, "navigator", { configurable: true, value: view.navigator });
let drag: ((event: DragEndEvent) => void) | undefined;
mock.module("@dnd-kit/core", () => ({
  DndContext: ({ children, onDragEnd }: { children: ReactNode; onDragEnd: typeof drag }) => { drag = onDragEnd; return createElement(Fragment, null, children); },
  closestCenter: () => {}, KeyboardSensor: class {}, PointerSensor: class {}, useSensor: () => ({}), useSensors: () => [],
}));
mock.module("@dnd-kit/sortable", () => ({ arrayMove, sortableKeyboardCoordinates: () => {}, verticalListSortingStrategy: () => {},
  SortableContext: ({ children }: { children: ReactNode }) => createElement(Fragment, null, children),
  useSortable: () => ({ attributes: {}, listeners: {}, setNodeRef: () => {}, transform: null, transition: undefined, isDragging: false }),
}));
type Pending = { url: string; options: RequestInit; resolve: (response: Response) => void };
const requests: Pending[] = [];
globalThis.fetch = Object.assign((url: RequestInfo | URL, options: RequestInit = {}) => {
  assert.ok(String(url).startsWith("/api/admin/"), "Unexpected outside request");
  return new Promise<Response>((resolve) => requests.push({ url: String(url), options, resolve }));
}, { preconnect: globalThis.fetch.preconnect });
const next = () => { const pending = requests.shift(); assert.ok(pending); return pending; };
const reply = async (pending: Pending, body: unknown, status = 200, headers: Record<string, string> = { "X-Has-More": "false", "X-Next-Cursor": "" }) => { await act(async () => { pending.resolve(Response.json(body, { status, headers })); }); };
const container = document.getElementById("root"); assert.ok(container);
let root = createRoot(container);
const Page = (await import("../app/(dashboard)/admin/projects/page")).default;
const List = (await import("../components/admin/AdminListPage")).default;
const projects = [{ id: "a", title: "Alpha", slug: "alpha", show: true }, { id: "b", title: "Beta", slug: "beta", show: true }];
const button = (text: string) => { const found = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === text); assert.ok(found, text); return found; };
const click = async (text: string) => { await act(() => { button(text).click(); }); };
const move = async (from = "a", to = "b") => { assert.ok(drag); await act(() => { drag?.({ active: { id: from }, over: { id: to } } as DragEndEvent); }); };
let passed = 0;
async function check(name: string, run: () => Promise<void>) { await run(); passed++; console.log("PASS", name); }
const mountList = async (endpoint: string) => {
  await act(() => { root.render(createElement(List<{ id: string; title: string }>, { title: "Projects", description: "Fixture", apiEndpoint: endpoint,
    basePath: "/admin/projects", icon: FolderKanban, getItemName: (item) => item.title,
    columns: [{ header: "Title", render: (item) => item.title }] })); });
};
try {
  await act(() => { root.render(createElement(Page)); }); await reply(next(), projects);
  await click("Reorder");
  await check("Reorder load failures stay unavailable and can retry", async () => {
    assert.ok(container.textContent?.includes("Loading projects"));
    assert.ok(!container.textContent?.includes("No projects yet"));
    await reply(next(), { error: "Fixture load failed" }, 503);
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /Fixture load failed/);
    assert.ok(!container.textContent?.includes("No projects yet"));
    await click("Retry load"); await reply(next(), projects);
    assert.ok(container.querySelector('[aria-label="Reorder Alpha"]'));
  });
  await check("Invalid drag stays clean; failed and unconfirmed saves keep edits", async () => {
    await move("missing"); assert.equal(button("Save Order").disabled, true);
    await move(); assert.equal(button("Save Order").disabled, false);
    await act(() => { button("Save Order").click(); button("Save Order").click(); });
    assert.equal(requests.length, 1); assert.equal(button("Back to List").disabled, true);
    const pending = next(); const saved = JSON.parse(String(pending.options.body)); assert.equal(saved.items[0].id, "b");
    await move("b", "a");
    await reply(pending, { error: "Fixture save failed" }, 503);
    assert.equal(button("Save Order").disabled, false);
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /Fixture save failed/);
    await click("Save Order"); const unconfirmed = next(); assert.equal(JSON.parse(String(unconfirmed.options.body)).items[0].id, "b");
    await reply(unconfirmed, {}); assert.equal(button("Save Order").disabled, false);
    await click("Save Order"); await reply(next(), { success: true }); assert.equal(button("Save Order").disabled, true);
  });
  await check("Leaving reorder aborts reads and ignores their late replies", async () => {
    await click("Back to List"); await reply(next(), projects);
    await click("Reorder"); const stale = next(); await click("Back to List");
    assert.equal(stale.options.signal?.aborted, true); await reply(next(), projects);
    await reply(stale, []); assert.ok(container.textContent?.includes("Alpha"));
  });
  await check("The server's 500-row reorder limit is visible and enforced", async () => {
    await click("Reorder"); await reply(next(), Array.from({ length: 501 }, (_, i) => ({ ...projects[0], id: String(i), title: `Project ${i}` })));
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /500/);
    await move("0", "1"); assert.equal(button("Save Order").disabled, true); assert.equal(requests.length, 0);
  });
  await act(() => { root.unmount(); }); root = createRoot(container);
  await mountList("/api/admin/projects"); await reply(next(), projects);
  await check("Delete confirmation keeps failed writes open and blocks duplicates", async () => {
    const remove = container.querySelector<HTMLButtonElement>('[aria-label="Delete Alpha"]'); assert.ok(remove);
    await act(() => { remove.click(); });
    assert.ok(document.querySelector('[role="alertdialog"]')); assert.equal(document.activeElement?.textContent, "Cancel");
    await click("Cancel"); assert.equal(document.querySelector('[role="alertdialog"]'), null);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
    assert.equal(document.activeElement, remove);
    await act(() => { remove.click(); });
    await act(() => { button("Delete").click(); button("Delete").click(); }); assert.equal(requests.length, 1);
    await reply(next(), { error: "Fixture delete failed" }, 503);
    assert.ok(document.querySelector('[role="alertdialog"]')); assert.match(document.querySelector('[role="alert"]')?.textContent || "", /Fixture delete failed/);
    await click("Delete"); await reply(next(), {}); assert.ok(document.querySelector('[role="alertdialog"]'));
    await click("Delete"); await reply(next(), { success: true }); assert.equal(document.querySelector('[role="alertdialog"]'), null);
    await reply(next(), [projects[1]]); assert.ok(!container.textContent?.includes("Alpha"));
  });
  await check("Old delete replies cannot reload an endpoint revisited later", async () => {
    const remove = container.querySelector<HTMLButtonElement>('[aria-label="Delete Beta"]'); assert.ok(remove); await act(() => { remove.click(); });
    await click("Delete"); const pending = next();
    await mountList("/api/admin/blogs"); await reply(next(), projects);
    await mountList("/api/admin/projects"); await reply(next(), projects);
    const latestRemove = container.querySelector<HTMLButtonElement>('[aria-label="Delete Alpha"]'); assert.ok(latestRemove); assert.equal(latestRemove.disabled, true);
    await reply(pending, { success: true }); assert.equal(requests.length, 0); assert.equal(latestRemove.disabled, false);
    assert.ok(container.textContent?.includes("Alpha"));
  });
  await check("Invalid list data stays unavailable and a retry can recover", async () => {
    await mountList("/api/admin/experiences"); await reply(next(), { rows: [] });
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /Invalid response/);
    assert.ok(!container.textContent?.includes("No projects yet"));
    await click("Retry"); await reply(next(), projects); assert.ok(container.textContent?.includes("Alpha"));
  });
  await check("A delete reply after unmount starts no new reads", async () => {
    const remove = container.querySelector<HTMLButtonElement>('[aria-label="Delete Alpha"]'); assert.ok(remove);
    await act(() => { remove.click(); }); await click("Delete"); const pending = next();
    await act(() => { root.unmount(); }); await reply(pending, { success: true }); assert.equal(requests.length, 0);
    root = createRoot(container);
  });
  await check("Paging values are bounded before SQL and headers advance only when more rows exist", async () => {
    const { parseListPage, listPageHeaders } = await import("../lib/list-page");
      for (const query of ["limit=0", "limit=101", "limit=", "limit=1.5", "after=-1", "after=", "after=1e2", "after=9007199254740992", "after=9007199254740991&limit=1"]) {
      assert.ok(parseListPage(new Request(`http://localhost/list?${query}`)).error, query);
    }
    assert.deepEqual(parseListPage(new Request("http://localhost/list")).page, { limit: 50, after: 0 });
    assert.equal(new Headers(listPageHeaders(50, 50, true)).get("X-Next-Cursor"), "100");
    assert.equal(new Headers(listPageHeaders(50, 50, false)).get("X-Next-Cursor"), "");
  });
  await check("Failed next pages keep the confirmed page and duplicate navigation sends once", async () => {
    await mountList("/api/admin/projects");
    await reply(next(), projects, 200, { "X-Has-More": "true", "X-Next-Cursor": "50" });
    await act(() => { button("Next").click(); button("Next").click(); });
    assert.equal(requests.length, 1);
    const pending = next(); assert.equal(new URL(pending.url, "http://localhost").searchParams.get("after"), "50");
    await reply(pending, { error: "Page unavailable" }, 503);
    assert.ok(container.textContent?.includes("Alpha"));
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /Page unavailable/);
    await click("Retry"); const retry = next();
    assert.equal(new URL(retry.url, "http://localhost").searchParams.get("after"), "50");
    await reply(retry, [{ id: "c", title: "Gamma" }]);
    assert.ok(container.textContent?.includes("Gamma"));
    assert.ok(!container.textContent?.includes("Alpha"));
    assert.equal(button("Next").disabled, true);
  });
  await check("Deleting the last row on a later page returns to the previous page", async () => {
    const remove = container.querySelector<HTMLButtonElement>('[aria-label="Delete Gamma"]'); assert.ok(remove);
    await act(() => remove.click()); await click("Delete"); await reply(next(), { success: true });
    const refresh = next(); assert.equal(new URL(refresh.url, "http://localhost").searchParams.get("after"), "0");
    await reply(refresh, projects);
    assert.ok(container.textContent?.includes("Alpha"));
    assert.equal(button("Previous").disabled, true);
  });
  console.log(passed, "offline admin order checks passed. No outside services were called.");
} finally { await act(() => { root.unmount(); }); view.close(); }
