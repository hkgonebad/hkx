/// <reference types="next/image-types/global" />
// Actual chat SDK and React components; only local synthetic replies and storage.
import assert from "node:assert/strict";
import { mock } from "bun:test";
import { act, createElement, Fragment, type ComponentType } from "react";
import { createUIMessageStreamResponse, type UIMessageChunk } from "ai";
import type { ContactDraft } from "../lib/contact-draft";

const { JSDOM } = require("jsdom") as { JSDOM: new (html: string, options: { url: string; storageQuota: number }) => { window: Window & typeof globalThis } };
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/chat", storageQuota: 8 * 1024 * 1024 });
const view = dom.window;
// This check covers keyboard/state paths, not browser layout or scroll position.
view.HTMLElement.prototype.scrollIntoView = () => {};
Object.assign(globalThis, { window: view, document: view.document, localStorage: view.localStorage, sessionStorage: view.sessionStorage,
  HTMLElement: view.HTMLElement, SVGElement: view.SVGElement, Element: view.Element, Node: view.Node, NodeFilter: view.NodeFilter, Event: view.Event,
  MutationObserver: view.MutationObserver, CustomEvent: view.CustomEvent, FormData: view.FormData, HTMLInputElement: view.HTMLInputElement,
  HTMLTextAreaElement: view.HTMLTextAreaElement, HTMLButtonElement: view.HTMLButtonElement, DocumentFragment: view.DocumentFragment,
  getComputedStyle: view.getComputedStyle.bind(view), IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, "navigator", { configurable: true, value: view.navigator });
class ResizeObserver { observe() {} unobserve() {} disconnect() {} }
Object.assign(globalThis, { ResizeObserver });
Object.assign(globalThis, { requestAnimationFrame: (run: FrameRequestCallback) => setTimeout(() => run(performance.now()), 0), cancelAnimationFrame: clearTimeout });
const paths: string[] = []; const eggs: string[] = [];
let routeId: string | undefined;
const router = { replace: (path: string) => paths.push(path), push: (path: string) => paths.push(path) };
const completeEgg = (egg: string) => eggs.push(egg);
let routeQuery = "";
let blockSessionStorage = false;
const sessionStorageApi = {
  getItem: (key: string) => { if (blockSessionStorage) throw new Error("storage blocked"); return view.sessionStorage.getItem(key); },
  setItem: (key: string, value: string) => { if (blockSessionStorage) throw new Error("storage blocked"); view.sessionStorage.setItem(key, value); },
  removeItem: (key: string) => { if (blockSessionStorage) throw new Error("storage blocked"); view.sessionStorage.removeItem(key); },
};
Object.assign(globalThis, { sessionStorage: sessionStorageApi });
mock.module("next/navigation", () => ({ usePathname: () => routeId ? `/chat/c/${routeId}` : "/chat", useSearchParams: () => new URLSearchParams(routeQuery), useRouter: () => router }));
mock.module("../components/Logo", () => ({ default: ({ className }: { className?: string }) => createElement("span", { className }) }));
mock.module("../components/Experience/ExperienceDialog", () => ({ default: () => null }));
mock.module("../contexts/EasterEggContext", () => ({ useEasterEggs: () => ({ completeEgg }) }));
const { createRoot } = await import("react-dom/client");
const { TooltipProvider } = await import("../components/ui/tooltip");
const container = document.getElementById("root"); assert.ok(container);
let root = createRoot(container);
type Pending = { url: string; options: RequestInit; resolve: (response: Response) => void };
const requests: Pending[] = [];
globalThis.fetch = Object.assign((url: RequestInfo | URL, options: RequestInit = {}) => {
  const path = String(url); assert.ok(["/api/chat", "/api/contact", "/api/analytics", "/api/resume"].includes(path), "Unexpected outside request");
  if (path === "/api/analytics") return Promise.resolve(Response.json({ success: true }));
  return new Promise<Response>((resolve, reject) => {
    options.signal?.addEventListener("abort", () => reject(new DOMException("Cancelled", "AbortError")), { once: true });
    requests.push({ url: path, options, resolve });
  });
}, { preconnect: globalThis.fetch.preconnect });
const next = () => { const request = requests.shift(); assert.ok(request); return request; };
const reply = async (pending: Pending, body: unknown, status = 200) => { await act(async () => { pending.resolve(Response.json(body, { status })); }); };
const button = (name: string) => { const found = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === name || item.getAttribute("aria-label") === name); assert.ok(found, name); return found; };
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const click = async (name: string) => { await act(async () => { button(name).click(); await settle(); }); };
const edit = async (input: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const prototype = input instanceof view.HTMLInputElement ? view.HTMLInputElement.prototype : view.HTMLTextAreaElement.prototype;
  await act(() => { Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(input, value); input.dispatchEvent(new view.Event("input", { bubbles: true })); });
};
const fresh = async <Props extends object>(Component: ComponentType<Props>, props: Props) => {
  await act(() => { root.unmount(); }); root = createRoot(container); paths.length = 0; eggs.length = 0;
  await act(async () => { root.render(createElement(TooltipProvider, null, createElement(Component, props))); await settle(); });
};
let passed = 0;
async function check(name: string, run: () => Promise<void>) { await run(); passed++; console.log("PASS", name); }
const draft: ContactDraft = { kind: "contact-draft", draftId: "11111111-1111-4111-8111-111111111111", name: "Fixture visitor", email: "fixture@example.com", message: "Synthetic contact message", expiresAt: new Date(Date.now() + 60_000).toISOString() };

try {
  const storage = await import("../lib/storage/conversation-storage");
  const now = new Date().toISOString();
  const saved = { id: "fixture-conversation", sessionId: "fixture-session-id", title: "Fixture history", createdAt: now, updatedAt: now,
    messages: [{ id: "fixture-message", role: "assistant", content: "Saved fixture text", timestamp: now, parts: [{ type: "text", text: 123 }, { type: "tool-submitContactForm", toolCallId: "fixture-tool", state: "output-available", input: {}, output: draft }] }] };
  await check("Broken stored parts keep readable text and valid contact cards", async () => {
    localStorage.setItem(storage.CONVERSATIONS_STORAGE_KEY, JSON.stringify([saved]));
    const restored = storage.getConversation(saved.id); assert.ok(restored);
    assert.equal(restored.messages[0].parts?.[0].type, "text");
    assert.equal(restored.messages[0].parts?.[0].type === "text" && restored.messages[0].parts[0].text, saved.messages[0].content);
    assert.ok(restored.messages[0].parts?.some((part) => part.type === "tool-submitContactForm"));
  });
  await check("Long valid saved text survives without using the server request window", async () => {
    const long = { ...saved, messages: [{ ...saved.messages[0], content: "x".repeat(20_000), parts: [{ type: "text", text: "x".repeat(20_000) }] }] };
    localStorage.setItem(storage.CONVERSATIONS_STORAGE_KEY, JSON.stringify([long]));
    assert.equal(storage.getConversation(saved.id)?.messages[0].content.length, 20_000);
    assert.equal(JSON.parse(localStorage.getItem(storage.CONVERSATIONS_STORAGE_KEY) || "[]").length, 1);
  });
  await check("Bad context keeps readable history and invalid dates stay unavailable", async () => {
    localStorage.setItem(storage.CONVERSATIONS_STORAGE_KEY, JSON.stringify([{ ...saved, context: {} }, { ...saved, updatedAt: "not a date" }]));
    const rows = storage.getConversations(); assert.equal(rows.length, 1); assert.equal(rows[0].context, undefined);
    assert.equal(rows[0].messages[0].content, saved.messages[0].content);
  });
  await check("Oversized storage stays untouched instead of being overwritten", async () => {
    const raw = " ".repeat(5 * 1024 * 1024 + 1); localStorage.setItem(storage.CONVERSATIONS_STORAGE_KEY, raw);
    assert.deepEqual(storage.getConversations(), []); assert.equal(storage.saveConversation(storage.createConversation()), false);
    assert.equal(localStorage.getItem(storage.CONVERSATIONS_STORAGE_KEY), raw); localStorage.clear();
  });
  const { ContactDraftCard, ContactForm } = await import("../components/chat/Contact");
  const confirmed: unknown[] = []; const prepared: unknown[] = [];
  await fresh(ContactDraftCard, { draft, onConfirmed: (...values: unknown[]) => confirmed.push(values) });
  await check("Contact confirmation blocks repeats and keeps failures retryable", async () => {
    await act(() => { button("Confirm and send").click(); button("Confirm and send").click(); }); assert.equal(requests.length, 1);
    await reply(next(), {}); assert.ok(container.querySelector('[role="alert"]')); assert.equal(confirmed.length, 0);
    await click("Confirm and send"); await reply(next(), { saved: true, notificationStatus: "disabled" });
    assert.equal(confirmed.length, 1); assert.match(container.textContent || "", /message is saved/); assert.equal(requests.length, 0);
  });
  await check("Leaving a contact confirmation aborts and ignores late success", async () => {
    await fresh(ContactDraftCard, { draft, onConfirmed: (...values: unknown[]) => confirmed.push(values) }); await click("Confirm and send");
    const pending = next(); await act(() => { root.unmount(); }); assert.equal(pending.options.signal?.aborted, true);
    await reply(pending, { saved: true }); assert.equal(confirmed.length, 1); root = createRoot(container);
  });
  await fresh(ContactForm, { onDraft: (value: unknown) => prepared.push(value) });
  const nameInput = container.querySelector<HTMLInputElement>('#contact-name'); const emailInput = container.querySelector<HTMLInputElement>('#contact-email'); const messageInput = container.querySelector<HTMLTextAreaElement>('#contact-message');
  assert.ok(nameInput); assert.ok(emailInput); assert.ok(messageInput);
  await edit(nameInput, draft.name); await edit(emailInput, draft.email); await edit(messageInput, draft.message);
  await check("Preparing a contact freezes fields, rejects malformed drafts and preserves text", async () => {
    const form = container.querySelector("form"); assert.ok(form);
    await act(() => { form.dispatchEvent(new view.Event("submit", { bubbles: true, cancelable: true })); form.dispatchEvent(new view.Event("submit", { bubbles: true, cancelable: true })); });
    assert.equal(requests.length, 1); assert.equal(container.querySelector('#contact-name')?.matches(":disabled"), true);
    await reply(next(), { kind: "contact-draft", draftId: draft.draftId, expiresAt: draft.expiresAt });
    assert.equal(prepared.length, 0); assert.equal(container.querySelector<HTMLInputElement>('#contact-name')?.value, draft.name);
    assert.ok(container.querySelector('[role="alert"]')); await click("Review message"); await reply(next(), draft, 201); assert.equal(prepared.length, 1);
  });
  await check("Leaving a contact form prevents a late draft from opening another view", async () => {
    await fresh(ContactForm, { onDraft: (value: unknown) => prepared.push(value) });
    const form = container.querySelector("form"); assert.ok(form);
    await act(() => { form.dispatchEvent(new view.Event("submit", { bubbles: true, cancelable: true })); }); const pending = next();
    await act(() => { root.unmount(); }); assert.equal(pending.options.signal?.aborted, true); await reply(pending, draft, 201);
    assert.equal(prepared.length, 1); root = createRoot(container);
  });
  const ChatInput = (await import("../components/chat/ChatInput")).default;
  await check("Chat input keeps IME composition and Shift Enter from sending", async () => {
    const sent: string[] = [];
    await fresh(ChatInput, { value: "Fixture text", onChange: () => {}, onSubmit: (text: string) => sent.push(text) });
    const input = container.querySelector("textarea"); assert.ok(input);
    await act(() => { input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true })); input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true, cancelable: true })); });
    assert.equal(sent.length, 0);
    await act(() => { input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); }); assert.deepEqual(sent, ["Fixture text"]);
  });
  await check("Command keyboard capture stays inside the chat input", async () => {
    const Palette = (await import("../components/chat/CommandPalette")).default;
    const choices: string[] = []; let closed = 0;
    const keyboardProbe = createElement(Fragment, {},
      createElement(ChatInput, { value: "/", commandsOpen: true, onChange: () => {}, onSubmit: () => assert.fail("Palette Enter must not submit") }),
      createElement(Palette, { input: "/", onSelect: (choice: string) => choices.push(choice), onClose: () => { closed++; } }),
      createElement("input", { id: "other-input" }));
    await fresh(Fragment, { children: keyboardProbe });
    const other = container.querySelector('#other-input'); const input = container.querySelector("textarea"); assert.ok(other); assert.ok(input);
    await act(() => { for (const key of ["ArrowDown", "Enter", "Escape"]) { const event = new view.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }); other.dispatchEvent(event); assert.equal(event.defaultPrevented, false); } });
    assert.deepEqual(choices, []); assert.equal(closed, 0);
    await act(() => { input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true })); }); assert.equal(choices.length, 0);
    await act(() => { input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })); input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); }); assert.equal(choices.length, 1);
  });

  await check("The resume link accepts only managed local PDF paths in development", async () => {
    const Welcome = (await import("../components/chat/ChatWelcome")).default;
    const url = "/api/local-media/resume/resume-1234-abcd.pdf";
    const previous = process.env.NODE_ENV;
    try {
      for (const [env, path, expected] of [
        ["development", url, url],
        ["development", "/api/local-media/resume/../test.pdf", null],
        ["production", url, null],
        ["production", "https://fixture.test/resume.pdf", "https://fixture.test/resume.pdf"],
      ] as const) {
        Object.assign(process.env, { NODE_ENV: env });
        await fresh(Welcome, { welcomeMsg: { greeting: "Resume", description: "Read" }, suggestions: [], context: "resume", onSuggestionClick() {}, onExperienceClick() {} });
        const pending = next();
        assert.equal(pending.url, "/api/resume");
        await reply(pending, { url: path });
        assert.equal(container.querySelector("a")?.getAttribute("href") ?? null, expected);
      }
    } finally {
      if (previous === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
      else Object.assign(process.env, { NODE_ENV: previous });
    }
  });
  Object.assign(process.env, { NODE_ENV: "development" });
  const motion = new view.EventTarget();
  Object.assign(view, { matchMedia: () => Object.assign(motion, { matches: false }) });
  const Chat = (await import("../components/chat/ChatInterface")).default;
  assert.equal((await import("zod/v4/core")).config().jitless, true, "Browser chat must work without eval");
  await check("Chat hydrates its server welcome without random text mismatches", async () => {
    const { renderToString } = await import("react-dom/server");
    const { hydrateRoot } = await import("react-dom/client");
    const random = Math.random;
    const errors: unknown[] = [];
    localStorage.clear(); routeId = undefined;
    await act(() => { root.unmount(); });
    const tree = createElement(TooltipProvider, null, createElement(Chat, {}));
    try {
      Math.random = () => 0;
      const html = renderToString(tree);
      Math.random = () => 0.99;
      assert.equal(renderToString(tree), html);
      container.innerHTML = html;
      await act(async () => {
        root = hydrateRoot(container, tree, { onRecoverableError: (error) => errors.push(error) });
        await settle();
      });
      assert.deepEqual(errors, []);
      assert.equal(requests.length, 0);
    } finally { Math.random = random; }
  });
  localStorage.clear(); routeId = undefined; await fresh(Chat, {});
  const ask = async (text: string) => { const input = container.querySelector<HTMLTextAreaElement>('textarea'); assert.ok(input); await edit(input, text); await click("Send message"); };
  const stream = async (pending: Pending, text: string, aiGenerated = true, suggestions: string[] = [], publicFact = false) => {
    const chunks: UIMessageChunk[] = [{ type: "start", messageId: crypto.randomUUID() }, { type: "text-start", id: "fixture-text" }, { type: "text-delta", id: "fixture-text", delta: text }, { type: "text-end", id: "fixture-text" }, { type: "finish", finishReason: "stop", messageMetadata: { aiGenerated, publicFact, suggestions } }];
    await act(async () => { pending.resolve(createUIMessageStreamResponse({ stream: new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close(); } }) })); await new Promise((resolve) => setTimeout(resolve, 10)); });
  };
  await check("Actual chat SDK sends once and renders a completed synthetic stream", async () => {
    const input = container.querySelector<HTMLTextAreaElement>('textarea'); assert.ok(input); await edit(input, "Fixture portfolio question");
    await act(async () => { button("Send message").click(); button("Send message").click(); await settle(); }); assert.equal(requests.length, 1);
    const pending = next(); const body = JSON.parse(String(pending.options.body)); assert.ok(body.sessionId); assert.ok(body.conversationId);
    await stream(pending, "Synthetic portfolio answer"); assert.ok(container.textContent?.includes("Synthetic portfolio answer"));
    assert.deepEqual(eggs.filter((egg) => egg === "conversationalist"), ["conversationalist"]);
  });
  await check("Reuse fills a new draft without sending again or replacing an edit", async () => {
    await click("Reuse question");
    const input = container.querySelector("textarea");
    assert.equal(input?.value, "Fixture portfolio question");
    assert.equal(document.activeElement, input);
    assert.equal(requests.length, 0);
    assert.equal(container.querySelector('[aria-label="Reuse question"]'), null);
    assert.ok(container.textContent?.includes("Synthetic portfolio answer"));
  });
  await check("A later non-AI reply cannot borrow a previous AI answer as evidence", async () => {
    eggs.length = 0; await ask("Fixture second question"); await stream(next(), "Static fixture reply", false, ["Which skills do you use?"], true);
    assert.ok(button("Which skills do you use?"));
    assert.equal(eggs.includes("conversationalist"), false);
  });
  await check("Retry uses one real SDK request and failed requests remain retryable", async () => {
    await ask("Fixture unavailable question");
    const failed = next();
    const turn = JSON.parse(String(failed.options.body)).messages[0].id;
    assert.ok(turn);
    await reply(failed, { error: "private provider text", code: "safety_unavailable" }, 503);
    assert.ok(container.querySelector('[role="alert"]')?.textContent?.includes("safety check"));
    assert.ok(!container.textContent?.includes("private provider text"));
    await act(async () => { button("Try again").click(); button("Try again").click(); await settle(); }); assert.equal(requests.length, 1);
    const retry = next();
    assert.equal(JSON.parse(String(retry.options.body)).messages[0].id, turn);
    assert.equal(JSON.parse(String(retry.options.body)).regenerate, true);
    await stream(retry, "Synthetic retry answer"); assert.ok(container.textContent?.includes("Synthetic retry answer"));
  });
  await check("A late contact confirmation preserves newer chat messages", async () => {
    localStorage.setItem(storage.CONVERSATIONS_STORAGE_KEY, JSON.stringify([{ ...saved, messages: [{ id: "contact-history", role: "assistant", content: "Fixture contact draft", timestamp: now,
      parts: [{ type: "text", text: "Fixture contact draft" }, { type: "tool-submitContactForm", toolCallId: "fixture-tool", state: "output-available", input: {}, output: draft }] }] }]));
    routeId = saved.id; await fresh(Chat, { conversationId: saved.id });
    await click("Confirm and send"); const contactRequest = next();
    await ask("Fixture question after contact"); await stream(next(), "Newer synthetic answer");
    await reply(contactRequest, { saved: true, notificationStatus: "disabled" });
    assert.ok(container.textContent?.includes("Newer synthetic answer")); assert.ok(container.textContent?.includes("message is saved"));
    assert.ok(storage.getConversation(saved.id)?.messages.some((message) => message.content.includes("Newer synthetic answer")));
  });
  await check("A route change ignores an older clipboard result", async () => {
    let finishCopy: (() => void) | undefined;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => new Promise<void>((resolve) => { finishCopy = resolve; }) } });
    await click("Copy answer"); assert.ok(finishCopy);
    const otherId = "other-fixture-conversation";
    const rows = storage.getConversations(); localStorage.setItem(storage.CONVERSATIONS_STORAGE_KEY, JSON.stringify([...rows, { ...saved, id: otherId, messages: [] }]));
    routeId = otherId; await act(async () => { root.render(createElement(TooltipProvider, null, createElement(Chat, { conversationId: otherId }))); await settle(); });
    await act(async () => { finishCopy?.(); await settle(); });
    assert.equal(document.querySelector('[aria-label="Answer copied"]'), null); assert.ok(!container.textContent?.includes("Newer synthetic answer"));
  });
  await check("An older aborted SDK request cannot change the next conversation", async () => {
    await ask("Fixture old-route question"); const older = next();
    const nextId = "next-fixture-conversation";
    localStorage.setItem(storage.CONVERSATIONS_STORAGE_KEY, JSON.stringify([...storage.getConversations(), { ...saved, id: nextId, messages: [] }]));
    routeId = nextId; await act(async () => { root.render(createElement(TooltipProvider, null, createElement(Chat, { conversationId: nextId }))); await settle(); });
    assert.equal(older.options.signal?.aborted, true);
    // Complete the old response while the new request is active; its finally cannot release the new lock.
    await ask("Fixture current-route question"); const current = next(); await stream(older, "Obsolete fixture answer");
    assert.ok(!container.textContent?.includes("Obsolete fixture answer"));
    await stream(current, "Current fixture answer"); assert.ok(container.textContent?.includes("Current fixture answer"));
    assert.ok(!storage.getConversation(nextId)?.messages.some((message) => message.content.includes("Obsolete fixture answer")));
  });
  await check("A long local conversation sends only the current user message", async () => {
    const longId = "long-fixture-conversation";
    const history = Array.from({ length: 55 }, (_, index) => ({ id: `long-message-${index}`, role: index % 2 ? "assistant" : "user", content: `Fixture old message ${index}`, timestamp: now, parts: [{ type: "text", text: `Fixture old message ${index}` }] }));
    localStorage.setItem(storage.CONVERSATIONS_STORAGE_KEY, JSON.stringify([{ ...saved, id: longId, messages: history }]));
    routeId = longId; await fresh(Chat, { conversationId: longId }); await ask("Fixture new question");
    const pending = next(); const body = JSON.parse(String(pending.options.body)); assert.equal(body.messages.length, 1);
    assert.equal(body.messages[0].role, "user"); assert.equal(body.messages[0].parts[0].text, "Fixture new question"); assert.equal(body.conversationId, longId);
    await stream(pending, "Synthetic long-chat answer"); assert.ok(container.textContent?.includes("Fixture old message 0"));
  });
  await check("Leaving actual chat aborts its request and a late stream gives no reward", async () => {
    await ask("Fixture late question"); const pending = next(); eggs.length = 0; await act(() => { root.unmount(); });
    assert.equal(pending.options.signal?.aborted, true); await stream(pending, "Late fixture answer");
    assert.equal(eggs.includes("conversationalist"), false); root = createRoot(container);
  });
  await check("An initial question waits for the conversation and sends once", async () => {
    localStorage.clear(); routeId = undefined;
    await fresh(Chat, { initialMessage: "Fixture initial question" });
    assert.equal(requests.length, 1);
    const pending = next(); const body = JSON.parse(String(pending.options.body));
    assert.ok(body.conversationId); assert.equal(body.messages[0].parts[0].text, "Fixture initial question");
    await stream(pending, "Synthetic initial answer");
    await act(async () => { root.render(createElement(TooltipProvider, null, createElement(Chat, { initialMessage: "Fixture initial question" }))); await settle(); });
    assert.equal(requests.length, 0); assert.ok(container.textContent?.includes("Synthetic initial answer"));
  });
  await check("A shared q link fills the draft without sending it", async () => {
    const ChatPage = (await import("../app/chat/page")).default;
    localStorage.clear(); routeId = undefined; routeQuery = "q=Shared+draft";
    await fresh(ChatPage, {});
    assert.equal(requests.length, 0);
    const input = container.querySelector<HTMLTextAreaElement>("textarea"); assert.ok(input);
    assert.equal(input.value, "Shared draft");
    routeQuery = "";
  });
  await check("A one time handoff sends once and clears itself", async () => {
    const { saveChatHandoff } = await import("../lib/chat-handoff");
    const ChatPage = (await import("../app/chat/page")).default;
    localStorage.clear(); routeId = undefined; routeQuery = "";
    saveChatHandoff("One time handoff");
    await fresh(ChatPage, {});
    assert.equal(requests.length, 1);
    const pending = next();
    assert.equal(JSON.parse(String(pending.options.body)).messages[0].parts[0].text, "One time handoff");
    await stream(pending, "Synthetic handoff answer");
    await fresh(ChatPage, {});
    assert.equal(requests.length, 0);
  });
  await check("A blocked session store uses the one time memory handoff", async () => {
    const { saveChatHandoff } = await import("../lib/chat-handoff");
    const ChatPage = (await import("../app/chat/page")).default;
    localStorage.clear(); routeId = undefined; routeQuery = ""; blockSessionStorage = true;
    saveChatHandoff("Blocked store handoff");
    await fresh(ChatPage, {});
    assert.equal(requests.length, 1);
    const pending = next();
    assert.equal(JSON.parse(String(pending.options.body)).messages[0].parts[0].text, "Blocked store handoff");
    await stream(pending, "Synthetic blocked storage answer");
    await fresh(ChatPage, {});
    assert.equal(requests.length, 0);
    blockSessionStorage = false;
  });
  await check("Suggestion count increments only on suggestion sends", async () => {
    localStorage.clear(); routeId = undefined; routeQuery = ""; await fresh(Chat, {});
    const quick = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("Tell me about"));
    assert.ok(quick); await act(async () => { quick.click(); await settle(); });
    const pending = next();
    assert.equal(JSON.parse(String(pending.options.body)).suggestionClicks, 1);
    const question = "Which skills do you use?";
    await stream(pending, "Synthetic suggestion answer", true, [question]);
    const id = JSON.parse(String(pending.options.body)).conversationId;
    assert.equal(storage.getConversation(id)?.suggestionClicks, 1);
    routeId = id;
    await fresh(Chat, { conversationId: id });
    assert.ok(button(question));
    await ask("And a typed follow-up");
    assert.ok(!container.textContent?.includes(question));
    const followup = next();
    assert.equal(JSON.parse(String(followup.options.body)).suggestionClicks, 1);
    await stream(followup, "Synthetic follow-up");
    routeId = undefined;
  });
  await check("The chat footer keeps the original compact content", async () => {
    assert.ok(!container.textContent?.includes("Contact me"));
    assert.ok(!container.textContent?.includes("You can also email"));
    assert.equal(container.querySelector('[role="status"]'), null);
    assert.equal(requests.length, 0);
  });
  await check("An empty chat keeps the welcome heading at the top", async () => {
    const previous = Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, "scrollHeight");
    Object.defineProperty(view.HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => 500 });
    try {
      localStorage.clear(); routeId = undefined;
      await fresh(Chat, {});
      assert.equal(container.querySelector<HTMLElement>('[role="log"][aria-label="Conversation"]')?.scrollTop, 0);
      assert.equal(requests.length, 0);
    } finally {
      if (previous) Object.defineProperty(view.HTMLElement.prototype, "scrollHeight", previous);
      else Reflect.deleteProperty(view.HTMLElement.prototype, "scrollHeight");
    }
  });
  await check("Stopping before the first token leaves the question ready to retry", async () => {
    localStorage.clear(); routeId = undefined; await fresh(Chat, {});
    await ask("My portfolio question");
    const pending = next();
    await click("Stop generating");
    assert.equal(pending.options.signal?.aborted, true);
    assert.ok(container.textContent?.includes("Reply stopped."));
    assert.deepEqual(paths, []);
    await click("Try again");
    const retry = next();
    assert.equal(JSON.parse(String(retry.options.body)).messages[0].id, JSON.parse(String(pending.options.body)).messages[0].id);
    await stream(retry, "A complete reply");
    assert.equal(container.textContent?.includes("Reply stopped."), false);
  });
  await check("Contact commands prepare and confirm a saved draft without AI", async () => {
    localStorage.clear(); routeId = undefined; await fresh(Chat, {});
    assert.equal(container.querySelector("form"), null);
    await ask("/contact"); assert.equal(requests.length, 0);
    const form = container.querySelector("form"); assert.ok(form);
    const name = form.querySelector<HTMLInputElement>("#contact-name");
    const email = form.querySelector<HTMLInputElement>("#contact-email");
    const message = form.querySelector<HTMLTextAreaElement>("#contact-message");
    assert.ok(name && email && message);
    await edit(name, draft.name);
    await edit(email, draft.email);
    await edit(message, draft.message);
    await act(() => { form.dispatchEvent(new view.Event("submit", { bubbles: true, cancelable: true })); });
    const pending = next(); assert.equal(pending.url, "/api/contact");
    assert.equal(JSON.parse(String(pending.options.body)).action, "draft");
    await reply(pending, draft, 201);
    assert.equal(container.querySelector("form"), null);
    assert.ok(container.querySelector('[aria-label="Contact message draft"]'));
    await click("Confirm and send"); const confirmation = next();
    assert.equal(confirmation.url, "/api/contact");
    assert.equal(JSON.parse(String(confirmation.options.body)).action, "confirm");
    await reply(confirmation, { saved: true, notificationStatus: "disabled" });
    assert.equal(requests.length, 0);
    const savedDraft = storage.getConversations().flatMap((row) => row.messages).flatMap((message) => message.parts ?? []).find((part) => part.type === "tool-submitContactForm");
    assert.ok(savedDraft && "output" in savedDraft && (savedDraft.output as { confirmed?: boolean }).confirmed);
  });
  await check("Only server metadata creates follow-ups and legacy comments stay hidden", async () => {
    const ChatMessage = (await import("../components/chat/ChatMessage")).default;
    const chosen: string[] = [];
    await fresh(ChatMessage, { message: { id: "suggestion-fixture", role: "assistant", metadata: {aiGenerated:true, suggestions:["What was your role at Sample?", "What was your role at Sample?", "/contact"]}, parts: [{ type: "text", text: "Confirmed public answer.\n<!-- SUGGESTIONS: Tell me about my work at SampleTell me about my work at Sample | Tell me about your work at Sample | How can I share my email? -->" }] }, copiedId: null, isLastAssistant: true, isLoading: false, onCopy: () => {}, onRegenerate: () => {}, onSuggestionClick: (text: string) => chosen.push(text) });
    const questions = [...container.querySelectorAll("button")].map((item) => item.textContent?.trim());
    assert.deepEqual(questions.filter(Boolean), ["What was your role at Sample?"]);
    await click("What was your role at Sample?");
    assert.deepEqual(chosen, ["What was your role at Sample?"]);
    assert.equal(container.textContent?.includes("SUGGESTIONS:"), false);
    assert.equal(container.textContent?.includes("How can I share my email?"), false);
    await fresh(ChatMessage, { message: { id: "empty-suggestions", role: "assistant", parts: [{ type: "text", text: "Please contact Alex Morgan directly.\n<!-- SUGGESTIONS: -->" }] }, copiedId: null, isLastAssistant: true, isLoading: false, onCopy: () => {}, onRegenerate: () => {}, onSuggestionClick: () => assert.fail("Empty suggestions must not create a question") });
    assert.ok(!container.textContent?.includes("SUGGESTIONS:"));
    assert.deepEqual([...container.querySelectorAll("button")].map((item) => item.textContent?.trim()).filter(Boolean), []);
  });
  await check("Streamdown renders incomplete text, GFM and code without active content or trackers", async () => {
    const ChatMessage = (await import("../components/chat/ChatMessage")).default;
    const render = async (text: string, isStreaming = false, role: "assistant" | "user" = "assistant") => {
      await fresh(ChatMessage, { message: { id: "markdown", role, parts: [{ type: "text", text }] }, isLastAssistant: true,
        copiedId: null, isStreaming, isLoading: isStreaming, onCopy() {}, onRegenerate() {} });
    };
    await render("I build **web apps", true);
    assert.equal(container.querySelector("strong")?.textContent, "web apps");
    assert.equal(container.querySelector("button"), null);
    await render([
      "# Portfolio", "**Work** and ~~old~~", "- [x] Shipped",
      "| Name | Year |\n|---|---|\n| Robot | 2026 |",
      "```html\n<!-- example -->\n```",
      "[Projects](/projects) [Off-site](https://example.org) [bad](javascript:alert%281%29)",
      "![track](https://example.org/remote.png) <img src='https://example.org/track'>",
      "<iframe src='https://example.org'></iframe><script>throw 1</script>",
    ].join("\n\n"));
    assert.equal(container.querySelector("h2")?.textContent, "Portfolio");
    assert.equal(container.querySelector("del")?.textContent, "old");
    assert.ok(container.querySelector("input[type=checkbox]:disabled"));
    assert.equal(container.querySelectorAll("td").length, 2);
    assert.ok(container.querySelector("pre")?.textContent?.includes("<!-- example -->"));
    assert.ok(container.querySelector("a[href='/projects']"));
    assert.ok(container.querySelector('a[rel~="noreferrer"]'));
    assert.equal(container.querySelector("img,iframe,script,a[href^='javascript:']"), null);
    await render("**literal**\n<!-- SUGGESTIONS: test -->", false, "user");
    assert.ok(container.textContent?.includes("**literal**\n<!-- SUGGESTIONS: test -->"));
  });
  await check("Failed contact tools share one form and cannot prepare while streaming", async () => {
    const ChatMessage = (await import("../components/chat/ChatMessage")).default;
    const failed = { id: "failed-contact", role: "assistant" as const, parts: ["one", "two"].map((toolCallId) => ({ type: "tool-submitContactForm" as const, toolCallId, state: "output-error" as const, input: {}, errorText: "Synthetic failure" })) };
    const props = { message: failed, copiedId: null, isLastAssistant: true, isLoading: false, onCopy: () => {}, onRegenerate: () => {}, onContactDraft: () => {} };
    await fresh(ChatMessage, props); assert.equal(container.querySelectorAll("form").length, 1);
    await fresh(ChatMessage, { ...props, isLoading: true }); assert.equal(container.querySelectorAll("form").length, 0);
    await fresh(ChatMessage, { ...props, message: { ...failed, parts: [...failed.parts, { type: "tool-submitContactForm", toolCallId: "ready", state: "output-available", input: {}, output: draft }] } });
    assert.equal(container.querySelectorAll("form").length, 0);
  });
  await check("An interrupted stream keeps the next draft and offers one retry without a reward", async () => {
    localStorage.clear(); routeId = undefined; routeQuery = "";
    await fresh(Chat, {});
    await ask("First question");
    const pending = next();
    const input = container.querySelector<HTMLTextAreaElement>("textarea");
    assert.ok(input && !input.disabled);
    await edit(input, "My next draft");
    await act(() => { input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
    assert.equal(input.value, "My next draft");
    assert.equal(requests.length, 0);
    eggs.length = 0;
    const chunks: UIMessageChunk[] = [
      { type: "start", messageId: crypto.randomUUID() },
      { type: "text-start", id: "lost" },
      { type: "text-delta", id: "lost", delta: "Partial text" },
    ];
    await act(async () => {
      pending.resolve(createUIMessageStreamResponse({ stream: new ReadableStream({ start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      } }) }));
      await settle();
    });
    assert.ok(container.textContent?.includes("That reply did not finish."));
    assert.ok(container.textContent?.includes("Partial text"));
    assert.equal(eggs.length, 0);
    await click("Try again");
    await stream(next(), "Full reply");
    assert.equal(input.value, "My next draft");
    assert.deepEqual(paths, []);
    assert.equal(container.textContent?.includes("Partial text"), false);
    assert.equal(container.querySelector('[role="alert"]'), null);
  });
  await check("Robot receives only the active reply phase and no message text", async () => {
    localStorage.clear(); routeId = undefined; routeQuery = "";
    const phases: string[] = [];
    const observe = (e: Event) => phases.push((e as CustomEvent).detail);
    window.addEventListener("portfolio:chat", observe);
    await fresh(Chat, {});
    await ask("Synthetic preview");
    const second = next();
    assert.equal(phases.at(-1), "thinking");
    let writer!: ReadableStreamDefaultController<UIMessageChunk>;
    await act(async () => {
      second.resolve(createUIMessageStreamResponse({ stream: new ReadableStream({ start(controller) { writer = controller; } }) }));
      writer.enqueue({ type: "start", messageId: crypto.randomUUID() });
      writer.enqueue({ type: "text-start", id: "preview" });
      writer.enqueue({ type: "text-delta", id: "preview", delta: "Fixture two" });
      await settle();
    });
    assert.equal(phases.at(-1), "talking");
    await act(async () => { writer.enqueue({ type: "text-end", id: "preview" }); writer.enqueue({ type: "finish", finishReason: "stop" }); writer.close(); await settle(); });
    assert.equal(phases.at(-1), "idle");
    assert.ok(phases.every(value => ["thinking", "talking", "idle", "error"].includes(value)));
    window.removeEventListener("portfolio:chat", observe);
  });
  console.log(passed, "offline chat checks passed. No outside services were called.");
} finally { await act(() => { root.unmount(); }); view.close(); }
