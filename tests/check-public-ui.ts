/// <reference types="next/image-types/global" />
// Actual public controls and sanitizer; no external network or saved settings.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mock } from "bun:test";
import { act, createElement, useState } from "react";

const { JSDOM } = require("jsdom");
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
const view = dom.window;
Object.assign(globalThis, {
  window: view, document: view.document, HTMLElement: view.HTMLElement,
  Node: view.Node, EventTarget: view.EventTarget, Event: view.Event, IS_REACT_ACT_ENVIRONMENT: true,
  localStorage: view.localStorage, sessionStorage: view.sessionStorage, Element: view.Element,
  NodeFilter: view.NodeFilter, MutationObserver: view.MutationObserver, CustomEvent: view.CustomEvent,
  DocumentFragment: view.DocumentFragment, getComputedStyle: view.getComputedStyle.bind(view),
  HTMLInputElement: view.HTMLInputElement, HTMLFormElement: view.HTMLFormElement,
});
Object.defineProperty(globalThis, "navigator", { configurable: true, value: view.navigator });
globalThis.fetch = Object.assign(async () => { throw new Error("Outside network is forbidden"); }, { preconnect: globalThis.fetch.preconnect });
mock.module("../components/animations/RevealOnScroll", () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
mock.module("server-only", () => ({}));
mock.module("next/image", () => ({ default: () => null }));
mock.module("next/navigation", () => ({ usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: () => {} }), notFound: () => { throw new Error("Fixture 404"); } }));
mock.module("next-themes", () => ({ useTheme: () => {
  const [theme, setTheme] = useState("dark");
  return { theme, setTheme };
} }));
const { createRoot } = await import("react-dom/client");
const container = document.getElementById("root"); assert.ok(container);
const root = createRoot(container);
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

try {
  const Experience = (await import("../components/Experience/Experience")).default;
  const body = `<p>${"Synthetic text ".repeat(35)}<strong>Full ending stays present</strong></p><script>bad()</script><a href="javascript:bad()">Unsafe link</a>`;
  await act(async () => {
    root.render(createElement(Experience, { experiences: [{ slug: "fixture-role", company: "Fixture", role: "Developer", startDate: "2020-01-01", endDate: "2021-01-01", location: "Synthetic", content: body, skills: [] }] }));
    await settle();
  });
  const content = container.querySelector(".exp-content"); assert.ok(content);
  assert.ok(content.textContent?.includes("Full ending stays present"));
  assert.equal(content.querySelector("script"), null);
  assert.equal(content.querySelector('a[href^="javascript:"]'), null);
  const toggle = container.querySelector("button"); assert.ok(toggle);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.match(content.className, /\bline-clamp-\d+\b/);
  await act(() => toggle.click());
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.doesNotMatch(content.className, /\bline-clamp-\d+\b/);
  await act(() => toggle.click());
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.ok(content.textContent?.includes("Full ending stays present"));
  console.log("PASS Experience keeps full safe HTML while collapse only changes its display");

  const Skills = (await import("../components/Skills/Skills")).default;
  await act(async () => { root.render(createElement(Skills, { skills: [{ id: "react", name: "React", category: "web" }, { id: "unknown", name: "New skill", category: "web" }] })); await settle(); });
  const skillIcons = container.querySelectorAll('[role="img"][tabindex="0"]');
  assert.equal(skillIcons.length, 2);
  for (const icon of skillIcons) {
    assert.ok(icon.querySelector("svg"));
    assert.ok(icon.querySelector(".size-skill"));
    assert.match(icon.querySelector(".bg-skill-tooltip")?.className || "", /group-hover:opacity-100.*group-focus-visible:opacity-100/);
    assert.doesNotMatch(icon.className, /border|bg-muted|min-h-11/);
  }
  const SlashCommandPills = (await import("../components/chat/SlashCommandPills")).default;
  let selectedCommand = "";
  await act(() => root.render(createElement(SlashCommandPills, { onSelect: (command) => { selectedCommand = command; } })));
  const commandPill = container.querySelector("button"); assert.ok(commandPill);
  assert.match(commandPill.className, /px-2 py-1/);
  assert.doesNotMatch(commandPill.className, /min-h-10|min-h-11/);
  await act(() => commandPill.click());
  assert.equal(selectedCommand, commandPill.textContent);
  console.log("PASS Compact skill icons keep tooltips and compact command pills still work");

  const ThemeSwitcher = (await import("../components/ThemeSwitcher")).default;
  await act(async () => { root.render(createElement(ThemeSwitcher)); await settle(); });
  for (const name of ["Light mode", "Dark mode", "System mode"]) {
    const themeButton: HTMLButtonElement | null = container.querySelector(`button[aria-label="${name}"]`); assert.ok(themeButton);
    assert.equal(themeButton.getAttribute("data-slot"), "button");
    await act(() => themeButton.click());
    assert.equal(themeButton.getAttribute("aria-pressed"), "true");
    assert.equal(container.querySelectorAll('[aria-pressed="true"]').length, 1);
  }
  console.log("PASS Theme controls keep their names and expose one active selection");

  const css = await readFile(new URL("../styles/globals.css", import.meta.url), "utf8");
  const light = css.split(":root {")[1]?.split("}")[0]; assert.ok(light);
  // ponytail: these tokens are neutral OKLCH; add full color conversion if their chroma changes.
  const lightness = (name: string) => {
    const match = light.match(new RegExp(`--${name}: oklch\\(([\\d.]+) 0 0\\)`)); assert.ok(match, name);
    return Number(match[1]);
  };
  const foreground = lightness("muted-foreground") ** 3;
  const background = lightness("background") ** 3;
  assert.equal(lightness("muted-foreground"), 0.556, "Keep the approved original muted colour");
  assert.ok((background + 0.05) / (foreground + 0.05) >= 4.5);
  const { SidebarProvider, useSidebar } = await import("../contexts/SidebarContext");
  const Sidebar = (await import("../components/sidebar/Sidebar")).default;
  function Menu() {
    const { setMobileOpen } = useSidebar();
    return createElement("button", { type: "button", onClick: () => setMobileOpen(true) }, "Open menu");
  }
  await act(async () => {
    root.render(createElement(SidebarProvider, null, createElement(Menu), createElement(Sidebar, { experiences: [] })));
    await settle();
  });
  const openMenu = container.querySelector("button"); assert.ok(openMenu);
  await act(async () => { openMenu.focus(); openMenu.click(); await settle(); });
  const navigation = document.querySelector('[role="dialog"]'); assert.ok(navigation);
  assert.ok(navigation.querySelector("h3.text-muted-foreground"), "Sidebar labels use the full muted text shade");
  const settings = [...navigation.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Settings"); assert.ok(settings);
  await act(async () => { settings.click(); await settle(); });
  // Radix closes its focus scope before opening the next controlled dialog.
  await act(async () => { await settle(); });
  const settingsDialog = document.querySelector('[role="dialog"]'); assert.ok(settingsDialog);
  assert.equal(settingsDialog.querySelector("h2")?.textContent, "Settings");
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
  console.log("PASS Mobile Settings opens after the navigation focus scope closes");
  const closePanel = async () => {
    const close = document.querySelector<HTMLButtonElement>('[role="dialog"] [data-slot="dialog-close"]'); assert.ok(close);
    await act(async () => { close.click(); await settle(); });
    await act(async () => { await settle(); });
  };
  await closePanel();
  assert.equal(document.activeElement, openMenu, "Settings opened from navigation returns to Open menu");
  const desktopSettings = container.querySelector<HTMLButtonElement>('aside button[aria-label="Settings"]'); assert.ok(desktopSettings);
  await act(async () => { desktopSettings.focus(); desktopSettings.click(); await settle(); });
  await closePanel();
  assert.equal(document.activeElement, desktopSettings, "Desktop Settings returns to its opener");
  await act(async () => { openMenu.focus(); openMenu.click(); await settle(); });
  // Select the close control by its visible label, not the first navigation action.
  const closeMenu = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((button) => button.textContent?.trim() === "Close"); assert.ok(closeMenu);
  await act(async () => { closeMenu.click(); await settle(); });
  await act(async () => { await settle(); });
  assert.equal(document.activeElement, openMenu, "Navigation returns to Open menu");
  const { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } = await import("../components/ui/dialog");
  function NativeDialog() {
    return createElement(Dialog, null,
      createElement(DialogTrigger, { asChild: true }, createElement("button", { type: "button" }, "Open native dialog")),
      createElement(DialogContent, null, createElement(DialogTitle, null, "Native dialog"), createElement(DialogDescription, null, "Synthetic focus check")));
  }
  await act(async () => { root.render(createElement(NativeDialog)); await settle(); });
  const nativeTrigger = container.querySelector("button"); assert.ok(nativeTrigger);
  assert.equal(document.activeElement, document.body);
  // A pointer click need not focus its button; Radix must still restore its own trigger.
  await act(async () => { nativeTrigger.click(); await settle(); });
  await closePanel();
  assert.equal(document.activeElement, nativeTrigger, "Native trigger fallback stays intact without a focused opener");
  console.log("PASS Controlled dialogs and sheets return keyboard focus to their opener");
  const { createDefaultState, EGG_IDS, getCompletedCount } = await import("../lib/easter-eggs");
  const { DropdownMenu, DropdownMenuTrigger } = await import("../components/ui/dropdown-menu");
  const PetMenu = (await import("../components/pet/PetMenu")).default;
  const { createPetState } = await import("@hkgonebad/pet/behavior");
  const pet = createPetState(["robot", "tux"]);
  const choices: string[] = [];
  const frame = (run: FrameRequestCallback) => setTimeout(() => run(0), 0);
  Object.assign(globalThis, { requestAnimationFrame: frame, cancelAnimationFrame: clearTimeout });
  function TestPetMenu() {
    return createElement(DropdownMenu, { defaultOpen: true, modal: false },
      createElement(DropdownMenuTrigger, null, "Play with Robot"),
      createElement(PetMenu, { state: pet.getSnapshot(), line: "Home", onChoose: action => choices.push(action) }));
  }
  await act(async () => { root.render(createElement(TestPetMenu)); await settle(); });
  const items = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const pick = async (name: string) => {
    const item = items().find(node => node.textContent === name);
    assert.ok(item, name);
    await act(async () => { item.click(); });
    await act(async () => { await settle(); });
  };
  assert.deepEqual(items().map(node => node.textContent), ["Letter trick", "Change outfit", "Moves", "Settings", "Throw away"]);
  assert.ok(items().every(node => node.querySelector("svg") && node.querySelector(".font-mono.text-xs")));
  await pick("Moves");
  assert.equal(document.activeElement?.textContent, "Back");
  assert.ok(items().some(node => node.textContent === "Rebuild"));
  await pick("Back");
  assert.equal(document.activeElement?.textContent, "Moves");
  await pick("Settings");
  await pick("Pause");
  assert.deepEqual(choices, ["toggle-pause"]);
  assert.equal(items().length, 0);
  console.log("PASS Compact Robot menu, keyboard focus and secondary controls");

  const progressState = createDefaultState();
  progressState.eggs.explorer.completed = true;
  mock.module("../contexts/EasterEggContext", () => ({ VisitMarker: () => null, useEasterEggs: () => {
    const [showProgressPopover, setShowProgressPopover] = useState(false);
    const completedCount = getCompletedCount(progressState);
    return { state: progressState, completedCount, allCompleted: completedCount === EGG_IDS.length,
      syncingProgress: false, progressError: null, retryProgress: async () => {}, showProgressPopover, setShowProgressPopover };
  } }));
  const EasterEggPopover = (await import("../components/easter-eggs/EasterEggPopover")).default;
  const { TooltipProvider } = await import("../components/ui/tooltip");
  await act(async () => { root.render(createElement(TooltipProvider, null, createElement(EasterEggPopover))); await settle(); });
  const progressButton = container.querySelector("button"); assert.ok(progressButton);
  assert.equal(progressButton.getAttribute("aria-label"), "Easter eggs: 1 of 9 found");
  assert.equal(progressButton.getAttribute("aria-expanded"), "false");
  await act(async () => { progressButton.focus(); progressButton.click(); await settle(); });
  assert.equal(progressButton.getAttribute("aria-expanded"), "true");
  const stamps = document.querySelectorAll<HTMLButtonElement>('[role="dialog"] [aria-pressed]');
  assert.equal(stamps.length, 9);
  assert.ok(progressButton.classList.contains("bg-transparent"));
  await act(() => { stamps[7].click(); });
  assert.match(document.body.textContent ?? "", /other twenty-four/);
  await act(() => { stamps[8].click(); });
  assert.match(document.body.textContent ?? "", /let it fly/);
  assert.ok(document.querySelector('[role="dialog"]'));
  await act(async () => { document.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await settle(); });
  await act(async () => { await settle(); });
  assert.equal(progressButton.getAttribute("aria-expanded"), "false");
  assert.equal(document.activeElement, progressButton);
  await act(async () => { progressButton.click(); await settle(); });
  await act(async () => { progressButton.click(); await settle(); });
  assert.equal(progressButton.getAttribute("aria-expanded"), "false", "Pressing the native trigger again closes progress");
  for (const id of EGG_IDS) progressState.eggs[id].completed = true;
  await act(async () => { progressButton.click(); await settle(); });
  const review = [...document.querySelectorAll("button")].find(item => item.textContent === "Request reward review");
  assert.ok(review);
  await act(async () => { review.click(); await settle(); });
  assert.ok(document.querySelector('[role="dialog"] input[type="email"]'));
  await act(async () => { document.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await settle(); });
  await act(async () => { await settle(); });
  assert.equal(document.activeElement === progressButton, true, "Return focus to the stamp menu");
  console.log("PASS Reward review opens from all nine stamps and Escape returns focus");
  mock.module("react-intersection-observer", () => ({ useInView: () => ({ ref: () => {}, inView: false }) }));
  const Projects = (await import("../components/Projects/Projects")).default;
  type PageRequest = { options: RequestInit; resolve: (response: Response) => void };
  const pageRequests: PageRequest[] = [];
  globalThis.fetch = Object.assign((url: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(String(url), "/api/projects", "Unexpected outside request");
    return new Promise<Response>((resolve) => pageRequests.push({ options, resolve }));
  }, { preconnect: globalThis.fetch.preconnect });
  const project = (id: string) => ({ id, title: `Project ${id}`, slug: id, date: "2025-01-01", modified: "2025-01-01", featuredImage: { node: { mediaItemUrl: "" } },
    project: { status: "Live", featured: false, show: true, staging: "", live: "", github: "" }, portfolioCategories: { edges: [] } });
  const showProjects = async (key: string) => {
    await act(async () => { root.render(createElement(Projects, { key, count: 12, showViewAll: false, portfolios: [project("a")], hasMore: true, endCursor: "12" })); await settle(); });
  };
  const pageButton = (name: string) => { const button = [...container.querySelectorAll<HTMLElement>("button, a[rel=next]")].find((item) => item.textContent?.trim() === name); assert.ok(button, name); return button; };
  const nextPage = () => { const request = pageRequests.shift(); assert.ok(request); assert.equal(JSON.parse(String(request.options.body)).after, "12"); return request; };
  const pageReply = async (request: PageRequest, body: unknown, status = 200) => { await act(async () => { request.resolve(Response.json(body, { status })); await settle(); }); };
  await showProjects("retry");
  assert.equal(container.querySelector('a[rel="next"]')?.getAttribute("href"), "/projects?page=2");
  assert.ok(container.querySelector("h1") && container.querySelector(".project h2"));
  await act(() => { pageButton("Load more projects").click(); pageButton("Load more projects").click(); });
  assert.equal(pageRequests.length, 1);
  await pageReply(nextPage(), { error: "Unavailable" }, 503);
  assert.equal(container.querySelectorAll(".project").length, 1);
  assert.ok(container.querySelector('[role="alert"]'));
  await act(() => pageButton("Retry").click());
  await pageReply(nextPage(), { projects: [], hasNextPage: true, endCursor: "24" });
  assert.ok(container.querySelector('[role="alert"]'));
  await act(() => pageButton("Retry").click());
  await pageReply(nextPage(), { projects: [project("a"), project("b")], hasNextPage: false, endCursor: null });
  assert.equal(container.querySelectorAll(".project").length, 2);
  assert.equal(pageRequests.length, 0);
  console.log("PASS Public paging blocks duplicate sends, keeps errors retryable and removes duplicate cards");
  await showProjects("empty"); await act(() => pageButton("Load more projects").click());
  await pageReply(nextPage(), { projects: [], hasNextPage: false, endCursor: null });
  assert.equal(container.querySelectorAll(".project").length, 1);
  assert.equal(container.querySelector('[role="alert"]'), null);
  assert.ok(!container.textContent?.includes("Load more projects"));
  console.log("PASS A valid empty final page ends paging without removing earlier cards");
  await showProjects("hidden"); await act(() => pageButton("Load more projects").click());
  await pageReply(nextPage(), { projects: [{ ...project("hidden"), project: { ...project("hidden").project, show: false } }], hasNextPage: false, endCursor: null });
  assert.ok(container.querySelector('[role="alert"]'));
  assert.equal(container.querySelectorAll(".project").length, 1);
  await act(() => pageButton("Retry").click()); const latePage = nextPage();
  await act(() => root.render(null)); assert.equal(latePage.options.signal?.aborted, true);
  await pageReply(latePage, { projects: [project("late")], hasNextPage: false, endCursor: null });
  assert.equal(container.children.length, 0);
  assert.equal(pageRequests.length, 0);
  console.log("PASS Hidden cards are refused and leaving cancels late public page results");
  const blogReads: { first: number; offset: number }[] = [];
  let previewDates: Record<string, string> | undefined;
  mock.module("../lib/blog-preview", () => ({ getBlogPreviewDates: async () => previewDates }));
  let blogCount = 6;
  const projectReads: number[] = [];
  mock.module("../lib/content-service", () => ({
    getPublicProjectCount: async () => 25,
    getProjectsPage: async (limit: number, offset: number) => {
      projectReads.push(offset);
      const more = offset + limit < 25;
      return { projects: [project(String(offset))], hasNextPage: more, endCursor: more ? String(offset + limit) : null };
    },
    getPublishedPostsPage: async (first: number, offset: number, dates?: Record<string, string>) => {
      blogReads.push({ first, offset });
      if (dates) return { posts: Array.from({ length: 17 }, (_, index) => ({
        slug: `preview-${index}`, title: `Local post ${index}`, draft: index < 11, featured: !index,
        date: index ? "2026-12-05" : "2026-12",
      })).slice(offset, offset + first), totalCount: 17, hasNextPage: offset + first < 17 };
      return { posts: Array.from({ length: Math.min(first, Math.max(0, blogCount - offset)) }, (_, index) => ({ slug: `blog-${offset + index}`, title: `Synthetic blog ${offset + index}`, content: "", excerpt: "", date: "2025-01-01" })), totalCount: blogCount, hasNextPage: offset + first < blogCount };
    },
  }));
  const projectPage = await import("../app/projects/page");
  const pageTwo = { searchParams: Promise.resolve({ page: "2" }) };
  const listing = await projectPage.default(pageTwo);
  await act(() => { root.render(listing); });
  await act(async () => { await settle(); });
  assert.deepEqual(projectReads, [12]);
  assert.equal((await projectPage.generateMetadata(pageTwo)).alternates?.canonical, "/projects?page=2");
  assert.ok(container.querySelector('.project a[href="/projects/12"]'));
  assert.equal(container.querySelector('a[rel="prev"]')?.getAttribute("href"), "/projects");
  assert.equal(container.querySelector('a[rel="next"]')?.getAttribute("href"), "/projects?page=3");
  await assert.rejects(projectPage.default({ searchParams: Promise.resolve({ page: "4" }) }), /Fixture 404/);
  await assert.rejects(projectPage.default({ searchParams: Promise.resolve({ page: "0" }) }), /Fixture 404/);
  assert.deepEqual(projectReads, [12, 36]);
  console.log("PASS Project pages have working previous and next links and their own canonical URL");
  const { formatBlogDate } = await import("../lib/utils");
  assert.equal(formatBlogDate("2026-12-19T23:00:00Z"), "Dec 19, 2026");
  const blogPageModule = await import("../app/blogs/page");
  const BlogsPage = blogPageModule.default;
  const showBlogPage = async (page?: string | string[]) => {
    const element = await BlogsPage({ searchParams: Promise.resolve({ page }) });
    await act(() => { root.render(element); });
    await act(async () => { await settle(); });
  };
  const { default: BlogList } = await import("../components/BlogList");
  const { PAGE_SIZE } = await import("../lib/pagination");
  await act(() => { root.render(createElement(BlogList, { posts: [], page: 2, loading: true })); });
  assert.equal(container.querySelectorAll('[aria-busy="true"] > [aria-hidden="true"]').length, PAGE_SIZE);
  assert.equal(container.querySelectorAll("article").length, 0);
  await showBlogPage();
  assert.equal(container.querySelector('[aria-busy="true"]'), null);
  assert.equal(container.querySelectorAll("article").length, 6);
  assert.ok(container.querySelector("h1") && container.querySelector("article h2"));
  assert.equal(container.querySelector('[aria-label="Blog pages"]'), null);
  blogCount = 25; await showBlogPage("2");
  assert.equal(container.querySelectorAll("article").length, 12);
  assert.equal(container.querySelector('a[rel="prev"]')?.getAttribute("href"), "/blogs");
  assert.equal(container.querySelector('a[rel="next"]')?.getAttribute("href"), "/blogs?page=3");
  const blogNav = () => {
    const nav = container.querySelector('nav[aria-label="Blog pages"]');
    assert.ok(nav);
    assert.equal(nav.querySelectorAll('[aria-current="page"]').length, 1);
    assert.equal(nav.querySelector('a[aria-current="page"]'), null);
    return nav;
  };
  assert.ok(blogNav().querySelector('[aria-current="page"]')?.textContent?.includes("02"));
  await showBlogPage("3"); assert.equal(container.querySelectorAll("article").length, 1);
  assert.equal(container.querySelector('a[rel="next"]'), null);
  assert.ok(blogReads.every((read) => read.first === 12));
  assert.equal((await blogPageModule.generateMetadata({ searchParams: Promise.resolve({}) })).alternates?.canonical, "/blogs");
  assert.equal((await blogPageModule.generateMetadata({ searchParams: Promise.resolve({ page: "2" }) })).alternates?.canonical, "/blogs?page=2");
  console.log("PASS Blog pages stay bounded and small lists keep their original layout");
  for (const value of ["0", "-1", "", "1.5", "1e2", "9007199254740992", ["1", "2"]]) {
    const reads = blogReads.length;
    await assert.rejects(showBlogPage(value), /Fixture 404/);
    const invalidMetadata = await blogPageModule.generateMetadata({ searchParams: Promise.resolve({ page: value }) });
    assert.equal(invalidMetadata.alternates?.canonical, null);
    assert.deepEqual(invalidMetadata.robots, { index: false, follow: true });
    assert.equal(blogReads.length, reads);
  }
  await assert.rejects(showBlogPage("4"), /Fixture 404/);
  blogCount = 1200;
  await showBlogPage("50");
  assert.deepEqual([...blogNav().querySelectorAll("a:not([rel])")].map(link => link.getAttribute("href")),
    ["/blogs", "/blogs?page=49", "/blogs?page=51", "/blogs?page=100"]);
  assert.equal(blogNav().textContent?.match(/…/g)?.length, 2);
  await showBlogPage("100");
  assert.equal(blogNav().querySelector('a[rel="next"]'), null);
  assert.equal(blogNav().querySelector('a[rel="prev"]')?.getAttribute("href"), "/blogs?page=99");
  previewDates = {};
  await showBlogPage();
  assert.equal(container.querySelectorAll("article").length, 12);
  assert.equal(container.textContent?.match(/Draft · /g)?.length, 11);
  assert.ok(container.querySelector("article")?.textContent?.includes("Featured"));
  assert.ok(container.textContent?.includes("Draft · Dec 2026"));
  assert.ok(container.textContent?.includes("Draft · Dec 5, 2026"));
  assert.equal(blogNav().querySelector('a[rel="prev"]'), null);
  assert.equal(blogNav().querySelector('a:not([rel])')?.getAttribute("href"), "/blogs?page=2");
  assert.equal(container.querySelector('a[rel="next"]')?.getAttribute("href"), "/blogs?page=2");
  assert.equal((await blogPageModule.generateMetadata({ searchParams: Promise.resolve({}) })).alternates?.canonical, null);
  await showBlogPage("2");
  assert.equal(container.querySelectorAll("article").length, 5);
  assert.equal(container.querySelector("article a")?.getAttribute("href"), "/blogs/preview-12?page=2");
  assert.ok(container.textContent?.includes("Page 2 of 2"));
  assert.ok(!container.textContent?.includes("Featured"));
  await assert.rejects(showBlogPage("3"), /Fixture 404/);
  console.log("PASS Invalid and out-of-range blog pages cannot show an empty success page");
  mock.module("next/headers", () => ({ headers: async () => new Headers() }));
  const About = (await import("../app/about/page")).default;
  const about = await About();
  await act(() => { root.render(about); });
  await act(async () => { await settle(); });
  const sample = container.querySelector('.bio a[href="/projects"]');
  assert.equal(sample?.querySelector("code")?.textContent, '<a href="/projects">My work</a>');
  assert.ok(sample?.getAttribute("aria-label")?.includes("My work"));
  const { SITE_CONFIG } = await import("../lib/constants");
  const contact = container.querySelector('.bio a[href^="mailto:"]');
  assert.equal(contact?.getAttribute("href"), `mailto:${SITE_CONFIG.author.email}`);
  assert.equal(contact?.textContent, "Let’s connect.");
  const skills = [...container.querySelectorAll(".bio em")].map((skill) => skill.textContent);
  for (const skill of ["HTML5", "React", "PostgreSQL", "Python"]) assert.ok(skills.includes(skill), skill);
  assert.ok(container.querySelector("h1") && container.textContent?.includes("Stack<Explorer>"));
  console.log("PASS About shows skills as text and the HTML example links to the project list");
  console.log("15 offline public UI groups passed. No outside services were called.");
} finally { await act(() => root.unmount()); view.close(); }
