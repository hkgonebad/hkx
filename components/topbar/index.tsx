"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import Socials from "@/components/socials";
import { isPrivatePage } from "@/lib/easter-eggs";
import EasterEggPopover from "@/components/easter-eggs/EasterEggPopover";
import { MessageSquare, Menu } from "lucide-react";
import { getConversation } from "@/lib/storage/conversation-storage";
import {
  CONVERSATIONS_CHANGED,
  CONVERSATIONS_STORAGE_KEY,
} from "@/lib/storage/conversation-storage";
import { useSidebar } from "@/contexts/SidebarContext";
import Logo from "@/components/Logo";
import { Button } from "@/components/ui/button";

const Topbar = () => {
  const pathname = usePathname();
  const [chatTitle, setChatTitle] = useState<string | null>(null);
  const { setMobileOpen } = useSidebar();

  // Check if we're on a chat page
  const isChatPage = pathname?.startsWith("/chat");

  useEffect(() => {
    const updateChatTitle = () => {
      if (isChatPage) {
        // Extract conversation ID from URL
        const match = pathname?.match(/\/chat\/c\/([^/]+)/);
        if (match) {
          const convId = match[1];
          const conv = getConversation(convId);
          setChatTitle(conv?.title || "New Chat");
        } else {
          setChatTitle("New Chat");
        }
      } else {
        setChatTitle(null);
      }
    };

    updateChatTitle();

    // Listen for storage changes (when conversation title updates)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === CONVERSATIONS_STORAGE_KEY || e.key === null) {
        updateChatTitle();
      }
    };

    window.addEventListener("storage", handleStorageChange);
    window.addEventListener(CONVERSATIONS_CHANGED, updateChatTitle);

    // Also listen for focus (when user comes back from another tab)
    window.addEventListener("focus", updateChatTitle);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener(CONVERSATIONS_CHANGED, updateChatTitle);
      window.removeEventListener("focus", updateChatTitle);
    };
  }, [pathname, isChatPage]);

  return (
    <header className="topBar sticky top-0 z-40 w-full backdrop-blur-sm">
      <div className="relative flex h-header w-full items-center gap-3 px-6 py-3 max-[380px]:gap-1 max-[380px]:px-2">
        {/* Mobile: hamburger + logo */}
        <div className="flex items-center gap-2 md:hidden">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen(true)}
            className="h-8 w-8"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>
          <Link href="/">
            <Logo size={20} className="h-5" animated />
          </Link>
        </div>

        {/* Desktop: Chat title */}
        {isChatPage && chatTitle && (
          <div className="text-muted-foreground hidden min-w-0 items-center gap-2 text-sm md:flex">
            <MessageSquare className="h-4 w-4" />
            <span className="truncate font-medium">{chatTitle}</span>
          </div>
        )}

        {/* Right side actions */}
        <div className="ml-auto flex shrink-0 items-center gap-3 max-[380px]:gap-1">
          {!isPrivatePage(pathname) && <EasterEggPopover />}
          <Socials />
        </div>
      </div>

      {/* Mobile: Chat title below header */}
      {isChatPage && chatTitle && (
        <div className="text-muted-foreground flex items-center gap-2 border-b px-6 py-2 text-sm md:hidden">
          <MessageSquare className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate font-medium">{chatTitle}</span>
        </div>
      )}
    </header>
  );
};

export default Topbar;
