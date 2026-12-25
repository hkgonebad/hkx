"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useSidebar } from "@/contexts/SidebarContext";
import { trackExperienceClick } from "@/lib/analytics";
import {
  CONVERSATIONS_CHANGED,
  CONVERSATIONS_STORAGE_KEY,
  getConversationSummaries,
} from "@/lib/storage/conversation-storage";
import type { ConversationSummary } from "@/types/conversation";
import type { ExperienceSummary } from "@/types/experience";
import { Briefcase, FileText, MessageSquare, PanelLeft, PanelLeftClose, PlusCircle, Settings, User } from "lucide-react";
import { BookOpen, FolderKanban } from "@/components/ui/icons";
import Logo from "@/components/Logo";
import SidebarButton from "./SidebarButton";
import SidebarSection from "./SidebarSection";
import SettingsDialog from "./SettingsDialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const PRIMARY_LINKS = [
  { icon: User, label: "About", href: "/about" },
  { icon: FolderKanban, label: "Projects", href: "/projects" },
  { icon: BookOpen, label: "Blog", href: "/blogs" },
];

function PrimaryLinks({ expanded }: { expanded: boolean }) {
  return (
    <SidebarSection isOpen={expanded}>
      {PRIMARY_LINKS.map((item) => (
        <SidebarButton key={item.href} {...item} isOpen={expanded} showWhenCollapsed={!expanded} />
      ))}
    </SidebarSection>
  );
}

function RecentLinks({
  experiences,
  conversations,
  expanded,
}: {
  experiences: ExperienceSummary[];
  conversations: ConversationSummary[];
  expanded: boolean;
}) {
  if (!expanded) return null;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <SidebarSection title="Experiences" isOpen>
        {experiences.length ? experiences.map((experience) => (
          <SidebarButton
            key={experience.slug}
            icon={Briefcase}
            logoUrl={experience.logo}
            label={experience.company}
            isOpen
            showWhenCollapsed={false}
            href={`/chat?context=experience:${encodeURIComponent(experience.slug)}`}
            onClick={() => trackExperienceClick(experience.slug, experience.company)}
          />
        )) : <p className="px-3 py-2 text-xs text-muted-foreground">No experiences found</p>}
      </SidebarSection>
      <SidebarSection title="Recent Chats" isOpen>
        {conversations.length ? conversations.map((conversation) => (
          <SidebarButton
            key={conversation.id}
            icon={MessageSquare}
            label={conversation.title}
            isOpen
            showWhenCollapsed={false}
            href={`/chat/c/${conversation.id}${conversation.context ? `?context=${encodeURIComponent(conversation.context)}` : ""}`}
          />
        )) : <p className="px-3 py-2 text-xs text-muted-foreground">No conversations yet</p>}
      </SidebarSection>
    </div>
  );
}

export default function Sidebar({ experiences }: { experiences: ExperienceSummary[] }) {
  const { isOpen, toggle, isMobileOpen, setMobileOpen } = useSidebar();
  const [showSettings, setShowSettings] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const pendingSettings = useRef(false);
  const router = useRouter();
  const pathname = usePathname();

  const reloadConversations = useCallback(
    () => setConversations(getConversationSummaries()),
    []
  );

  useEffect(() => {
    // localStorage is external state; load it after browser hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reloadConversations();
    const handleStorage = (event: StorageEvent) => {
      if (event.key === CONVERSATIONS_STORAGE_KEY || event.key === null) reloadConversations();
    };
    window.addEventListener(CONVERSATIONS_CHANGED, reloadConversations);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", reloadConversations);
    return () => {
      window.removeEventListener(CONVERSATIONS_CHANGED, reloadConversations);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", reloadConversations);
    };
  }, [reloadConversations]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname intentionally closes the mobile menu after route changes.
  useEffect(() => setMobileOpen(false), [pathname, setMobileOpen]);

  const openSettings = () => {
    if (isMobileOpen) {
      pendingSettings.current = true;
      setMobileOpen(false);
    } else {
      setShowSettings(true);
    }
  };

  const handleMobileOpenChange = (open: boolean) => {
    setMobileOpen(open);
  };

  const newChat = () => router.push("/chat");
  const chatButton = (expanded: boolean) => (
    <Button
      type="button"
      onClick={newChat}
      variant="outline"
      aria-label="New chat"
      className={cn("w-full overflow-hidden border-brand/30 bg-brand/10 text-brand opacity-80 transition-all duration-300 hover:bg-brand/20 hover:opacity-100", !expanded && "ml-auto justify-center px-0")}
      size={expanded ? "default" : "icon"}
    >
      <PlusCircle className={cn("h-4 w-4 shrink-0", expanded && "mr-2")} />
      {expanded && <span className="text-sm whitespace-nowrap text-red-800 dark:text-red-300">New Chat</span>}
    </Button>
  );

  const bottomLinks = (expanded: boolean, mobile = false) => (
    <div className={cn("space-y-1 bg-sidebar-surface p-3", !expanded && "px-2")}>
      {(expanded || mobile) && (
        <SidebarButton icon={FileText} label="Resume" isOpen={expanded || mobile} href="/chat?context=resume" showWhenCollapsed={false} />
      )}
      <SidebarButton icon={Settings} label="Settings" isOpen={expanded || mobile} onClick={openSettings} showWhenCollapsed={!expanded && !mobile} />
    </div>
  );

  return (
    <>
      <Sheet open={isMobileOpen} onOpenChange={handleMobileOpenChange}>
        <SheetContent
          side="left"
          className="w-72 border-r p-0"
          onCloseAutoFocus={() => {
            if (pendingSettings.current) {
              pendingSettings.current = false;
              setShowSettings(true);
            }
          }}
        >
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <div className="flex h-full flex-col bg-sidebar-surface">
            <div className="flex h-header shrink-0 items-center px-4"><Link href="/" aria-label="Home"><Logo className="h-6" animated /></Link></div>
            <div className="p-3">{chatButton(true)}</div>
            <PrimaryLinks expanded />
            <RecentLinks experiences={experiences} conversations={conversations} expanded />
            <div className="shrink-0">{bottomLinks(true, true)}</div>
          </div>
        </SheetContent>
      </Sheet>

      <aside className={cn("sticky top-0 z-50 hidden h-dvh shrink-0 flex-col border-border border-r bg-sidebar-surface md:flex", "transition-[width] duration-300 ease-in-out", isOpen ? "w-64" : "w-16")}>
        <div className={cn("flex h-header shrink-0 items-center px-4", !isOpen && "justify-center px-2")}>
          {isOpen ? (
            <>
              <Link href="/" className="min-w-0 flex-1"><Logo className="h-6" animated /></Link>
              <TooltipProvider delayDuration={300}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label="Collapse sidebar" onClick={toggle} className="h-8 w-8 shrink-0 opacity-60 transition-opacity hover:opacity-100">
                      <PanelLeftClose className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Collapse sidebar</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </>
          ) : (
            <div className="group relative flex w-full justify-center">
              <Link href="/" aria-label="Home" className="flex items-center justify-center opacity-100 transition-opacity duration-200 group-hover:pointer-events-none group-hover:opacity-0 group-focus-within:pointer-events-none group-focus-within:opacity-0">
                <Logo className="h-6" animated />
              </Link>
              <TooltipProvider delayDuration={300}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label="Expand sidebar" onClick={toggle} className="pointer-events-none absolute h-8 w-8 opacity-0 transition-opacity duration-200 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
                      <PanelLeft className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Expand sidebar</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          )}
        </div>
        <div className="shrink-0 p-3">{chatButton(isOpen)}</div>
        <PrimaryLinks expanded={isOpen} />
        <RecentLinks experiences={experiences} conversations={conversations} expanded={isOpen} />
        {bottomLinks(isOpen)}
      </aside>
      <SettingsDialog open={showSettings} onOpenChange={setShowSettings} />
    </>
  );
}
