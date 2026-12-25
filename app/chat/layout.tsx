import { warmChatPolicy } from "@/lib/ai-service";
import PageVisit from "@/components/easter-eggs/Visit";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Chat",
  alternates: { canonical: "/chat" },
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

export default function ChatLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  warmChatPolicy();
  return <><PageVisit section="/chat" />{children}</>;
}
