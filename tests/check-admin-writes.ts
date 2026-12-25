// Real editor/skills components with fake fetch and synthetic browser storage.
import assert from "node:assert/strict";
import { mock } from "bun:test";
import { act, createElement, useState, type ComponentType } from "react";

const { JSDOM } = require("jsdom") as { JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis } };
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
const view = dom.window;
Object.assign(globalThis, { window: view, document: view.document, localStorage: view.localStorage,
  HTMLElement: view.HTMLElement, Element: view.Element, Node: view.Node, EventTarget: view.EventTarget, Event: view.Event, NodeFilter: view.NodeFilter,
  MutationObserver: view.MutationObserver, CustomEvent: view.CustomEvent, HTMLInputElement: view.HTMLInputElement,
  HTMLFormElement: view.HTMLFormElement, HTMLSelectElement: view.HTMLSelectElement,
  HTMLTextAreaElement: view.HTMLTextAreaElement, HTMLButtonElement: view.HTMLButtonElement,
  DocumentFragment: view.DocumentFragment,
  getComputedStyle: view.getComputedStyle.bind(view), IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, "navigator", { configurable: true, value: view.navigator });
Object.assign(globalThis, { requestAnimationFrame: (run: FrameRequestCallback) => setTimeout(() => run(performance.now()), 0), cancelAnimationFrame: clearTimeout });
const paths: string[] = [];
process.env.NEXT_PUBLIC_MEDIA_URL = "https://media.example.com";
mock.module("next/navigation", () => ({ useRouter: () => ({ push: (path: string) => paths.push(path) }) }));
const { createRoot } = await import("react-dom/client");
const container = document.getElementById("root"); assert.ok(container);
let root = createRoot(container);
type Pending = { url: string; options: RequestInit; resolve: (response: Response) => void };
const requests: Pending[] = [];
globalThis.fetch = Object.assign((url: RequestInfo | URL, options: RequestInit = {}) => {
  assert.ok(String(url).startsWith("/api/admin/"), "Unexpected outside request");
  return new Promise<Response>((resolve) => requests.push({ url: String(url), options, resolve }));
}, { preconnect: globalThis.fetch.preconnect });
const next = () => { const request = requests.shift(); assert.ok(request); return request; };
const reply = async (pending: Pending, body: unknown, status = 200) => { await act(async () => { pending.resolve(Response.json(body, { status })); }); };
const button = (name: string) => { const found = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === name || item.getAttribute("aria-label") === name); assert.ok(found, name); return found; };
const click = async (name: string) => { await act(() => { button(name).click(); }); };
const edit = async (input: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const prototype = input instanceof view.HTMLInputElement ? view.HTMLInputElement.prototype : view.HTMLTextAreaElement.prototype;
  await act(() => { Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(input, value); input.dispatchEvent(new view.Event("input", { bubbles: true })); });
};
const fresh = async (Component: ComponentType<{ id?: string }>, id?: string) => {
  await act(() => { root.unmount(); }); root = createRoot(container); localStorage.clear(); paths.length = 0;
  await act(() => { root.render(createElement(Component, { id })); });
};
let passed = 0;
async function check(name: string, run: () => Promise<void>) { await run(); passed++; console.log("PASS", name); }
try {
  const Skills = (await import("../app/(dashboard)/admin/skills/page")).default;
  await fresh(Skills);
  await check("Skills failed reads show unavailable and can retry", async () => {
    await reply(next(), { error: "Fixture load failed" }, 503);
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /Fixture load failed/);
    assert.ok(!container.textContent?.includes("No managed skills"));
    await click("Retry"); await reply(next(), { managed: [{ id: "skill-a", name: "React", category: "framework" }], fromExperiences: ["TypeScript"] });
    assert.ok(container.textContent?.includes("React"));
  });
  await check("Failed skill adds keep the name and block duplicate writes", async () => {
    const input = container.querySelector<HTMLInputElement>('#skill-name'); assert.ok(input); await edit(input, "New skill");
    await act(() => { button("Add").click(); button("Add").click(); }); assert.equal(requests.length, 1);
    const pending = next(); assert.equal(JSON.parse(String(pending.options.body)).name, "New skill");
    await reply(pending, { error: "Fixture add failed" }, 503); assert.equal(input.value, "New skill"); assert.equal(requests.length, 0);
    await click("Add"); await reply(next(), {}); assert.equal(input.value, "New skill"); assert.equal(requests.length, 0);
    await click("Add"); await reply(next(), { id: "skill-b", name: "New skill", category: "general" });
    assert.equal(input.value, ""); await reply(next(), { managed: [{ id: "skill-a", name: "React", category: "framework" }], fromExperiences: ["TypeScript"] });
  });
  await check("Failed skill edits stay open and reject another record's response", async () => {
    await click("Edit React"); const input = container.querySelector<HTMLInputElement>('tbody input'); assert.ok(input); await edit(input, "React changed");
    await click("Save React"); await reply(next(), { error: "Fixture edit failed" }, 503); assert.equal(input.value, "React changed");
    await click("Save React"); await reply(next(), { id: "another", name: "React changed", category: "framework" });
    assert.equal(input.isConnected, true); assert.equal(requests.length, 0);
    await click("Cancel editing React");
  });
  await check("Skill imports are keyboard buttons and delete errors keep confirmation open", async () => {
    const importButton = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("TypeScript")); assert.ok(importButton);
    await act(() => { importButton.click(); }); await reply(next(), { error: "Fixture import failed" }, 503); assert.equal(requests.length, 0);
    await click("Delete React");
    await click("Cancel"); await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
    assert.equal(document.activeElement?.getAttribute("aria-label"), "Delete React");
    await click("Delete React"); await click("Delete"); await reply(next(), {}); assert.ok(document.querySelector('[role="alertdialog"]'));
    await click("Delete"); await reply(next(), { success: true }); await reply(next(), { managed: [], fromExperiences: [] });
    assert.ok(container.textContent?.includes("No skills yet"));
  });
  const Contacts = (await import("../app/(dashboard)/admin/contacts/page")).default;
  const contact = { id: "fixture-contact", name: "Fixture visitor", email: "fixture@example.com", message: "Fixture message", referrer: null, conversationId: null, status: "new", adminNotes: null, createdAt: "2025-01-01", notificationStatus: "accepted" };
  await fresh(Contacts);
  await check("Bad contact rows stay unavailable and can retry", async () => {
    await reply(next(), [{}]);
    assert.ok(container.querySelector('[role="alert"]')); assert.ok(!container.textContent?.includes("No contact submissions"));
    await click("Retry"); await reply(next(), [contact]); assert.ok(container.textContent?.includes(contact.name));
  });
  await check("Contact delete failures stay open and late replies cannot reload", async () => {
    await click(`Delete message from ${contact.name}`);
    const action = document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]'); assert.ok(action);
    await act(() => { action.click(); action.click(); }); assert.equal(requests.length, 1);
    await reply(next(), {}); assert.ok(document.querySelector('[role="alertdialog"]')); assert.ok(container.textContent?.includes(contact.name));
    await click("Delete"); await reply(next(), { success: true }); await reply(next(), []);
    assert.equal(document.querySelector('[role="alertdialog"]'), null); assert.ok(container.textContent?.includes("No contact submissions"));
    await fresh(Contacts); await reply(next(), [contact]); await click(`Delete message from ${contact.name}`); await click("Delete");
    const late = next(); await act(() => { root.unmount(); }); await reply(late, { success: true }); assert.equal(requests.length, 0);
    root = createRoot(container);
  });
  const recordId = "11111111-1111-4111-8111-111111111111";
  const editors = [
    { name: "Project", module: "../components/admin/ProjectEditor", route: "/admin/projects", field: "title",
      record: { title: "Fixture project", slug: "fixture-project", content: "<p>Fixture text</p>", show: true, featured: false, categories: [] } },
    { name: "Blog", module: "../components/admin/BlogEditor", route: "/admin/blogs", field: "title",
      record: { title: "Fixture blog", slug: "fixture-blog", content: "<p>Fixture text</p>", published: true } },
    { name: "Experience", module: "../components/admin/ExperienceEditor", route: "/admin/experiences", field: "company",
      record: { title: "Fixture role", slug: "fixture-role", company: "Fixture company", role: "Developer", startDate: "2025-01-01", content: "<p>Fixture text</p>", skills: [] } },
  ];
  for (const editor of editors) {
    const Component = (await import(editor.module)).default as ComponentType<{ id?: string }>;
    const mount = async () => {
      await fresh(Component, recordId);
      for (const pending of requests.splice(0)) await reply(pending,
        pending.url.endsWith("categories") ? [] : pending.url.endsWith("skills") ? { managed: [], fromExperiences: [] } : editor.record);
    };
    await mount();
    await check(`${editor.name} saves freeze edits and keep drafts until confirmed`, async () => {
      const input = container.querySelector<HTMLInputElement>(`#${editor.field}`); assert.ok(input);
      const image = container.querySelector<HTMLInputElement>(editor.name === "Experience" ? '#logo' : '#featuredImage'); assert.ok(image);
      const file = image.parentElement?.parentElement?.querySelector<HTMLInputElement>('input[type="file"]'); assert.ok(file);
      Object.defineProperty(file, "files", { configurable: true, value: [new File(["fixture"], "fixture.webp", { type: "image/webp" })] });
      await act(() => { file.dispatchEvent(new view.Event("change", { bubbles: true })); });
      const upload = next(); assert.equal(button("Update").disabled, true); assert.equal(button("Delete").disabled, true);
      await reply(upload, {}); assert.equal(button("Update").disabled, false);
      await act(() => { button("Update").click(); button("Update").click(); }); assert.equal(requests.length, 1);
      const pending = next(); assert.equal(pending.options.method, "PUT"); assert.equal(input.matches(":disabled"), true);
      assert.equal(button("Delete").disabled, true); await reply(pending, { error: "Fixture save failed" }, 503);
      assert.equal(paths.length, 0); assert.equal(input.matches(":disabled"), false);
      await click("Update"); await reply(next(), {}); assert.equal(paths.length, 0);
      await click("Update"); await reply(next(), { id: "another", ...editor.record }); assert.equal(paths.length, 0);
      await click("Update"); await reply(next(), { id: recordId, ...editor.record }); assert.deepEqual(paths, [editor.route]);
    });
    await mount();
    await check(`${editor.name} delete failure stays open and late replies cannot navigate`, async () => {
      await click("Delete"); const action = document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]'); assert.ok(action);
      await act(() => { action.click(); action.click(); }); assert.equal(requests.length, 1);
      await reply(next(), {}); assert.equal(paths.length, 0); assert.ok(document.querySelector('[role="alertdialog"]'));
      const retry = document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]'); assert.ok(retry); await act(() => { retry.click(); });
      await reply(next(), { success: true }); assert.deepEqual(paths, [editor.route]); assert.equal(document.querySelector('[role="alertdialog"]'), null);
      await mount(); await click("Delete");
      const confirm = document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]'); assert.ok(confirm); await act(() => { confirm.click(); });
      const pending = next(); await act(() => { root.unmount(); }); await reply(pending, { success: true }); assert.equal(paths.length, 0);
      root = createRoot(container);
    });
    await check(`${editor.name} invalid reads stay unavailable instead of opening a blank form`, async () => {
      await fresh(Component, recordId);
      for (const pending of requests.splice(0)) await reply(pending,
        pending.url.endsWith("categories") ? [] : pending.url.endsWith("skills") ? { managed: [], fromExperiences: [] } : {});
      assert.ok(container.querySelector('[role="alert"]')); assert.equal(button("Update").disabled, true);
      assert.equal(paths.length, 0);
    });
  }
  const ImageField = (await import("../components/admin/ImageUploadField")).default;
  const Markdown = (await import("../components/admin/MarkdownEditor")).default;
  const busy: boolean[] = [];
  function ImageProbe() {
    const [value, setValue] = useState("");
    return createElement(ImageField, { id: "image", label: "Image", value, onChange: setValue, onUploadingChange: (value) => busy.push(value) });
  }
  function MarkdownProbe() {
    const [value, setValue] = useState("Original text");
    return createElement(Markdown, { value, onChange: setValue, onUploadingChange: (value) => busy.push(value) });
  }
  const upload = async () => {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]'); assert.ok(input);
    Object.defineProperty(input, "files", { configurable: true, value: [new File(["fixture"], "fixture.webp", { type: "image/webp" })] });
    await act(() => { input.dispatchEvent(new view.Event("change", { bubbles: true })); input.dispatchEvent(new view.Event("change", { bubbles: true })); });
    assert.equal(requests.length, 1, "One upload may run at a time"); return next();
  };
  await fresh(ImageProbe);
  await check("Image upload failure stays visible and balances parent busy state", async () => {
    busy.length = 0; await reply(await upload(), { error: "Fixture upload failed" }, 503);
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /Fixture upload failed/);
    assert.deepEqual(busy, [true, false]);
    await reply(await upload(), { url: "javascript:fixture", key: "featured/fixture.webp" });
    assert.equal(container.querySelector<HTMLInputElement>('#image')?.value, "");
    assert.ok(container.querySelector('[role="alert"]'));
  });
  await check("Leaving during an image upload aborts it and ignores a late reply", async () => {
    const pending = await upload(); await act(() => { root.unmount(); }); assert.equal(pending.options.signal?.aborted, true);
    await reply(pending, { url: "https://media.example.com/featured/fixture.webp", key: "featured/fixture.webp" }); root = createRoot(container);
  });
  await fresh(MarkdownProbe);
  await check("Markdown upload uses newer text and stops after leaving", async () => {
    busy.length = 0; const pending = await upload();
    const textarea = container.querySelector<HTMLTextAreaElement>("textarea"); assert.ok(textarea); await edit(textarea, "Newer edited text");
    await reply(pending, { url: "https://media.example.com/uploads/fixture.webp", key: "uploads/fixture.webp" });
    assert.ok(textarea.value.startsWith("Newer edited text")); assert.ok(textarea.value.includes("fixture.webp")); assert.deepEqual(busy, [true, false]);
    const late = await upload(); await act(() => { root.unmount(); }); assert.equal(late.options.signal?.aborted, true);
    await reply(late, { url: "https://media.example.com/uploads/fixture.webp", key: "uploads/fixture.webp" }); root = createRoot(container);
  });
  console.log(passed, "offline admin write checks passed. No outside services were called.");
} finally { await act(() => { root.unmount(); }); view.close(); }
