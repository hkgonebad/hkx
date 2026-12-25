// app/chat/c/[id]/page.tsx
"use client";

import { Suspense, use } from "react";
import Link from "next/link";
import ChatInterface from "@/components/chat/ChatInterface";
import ChatSkeleton from "@/components/chat/ChatSkeleton";
import { getConversation } from "@/lib/storage/conversation-storage";
import { useMounted } from "@/hooks/useMounted";

interface ChatConversationPageProps {
  params: Promise<{
    id: string;
  }>;
}

function ChatConversationContent({
  conversationId,
}: {
  conversationId: string;
}) {
  const mounted = useMounted();
  const isValid = mounted && !!getConversation(conversationId);

  if (!mounted) return <ChatSkeleton />;
  if (!isValid) {
    return (
      <section className="mx-auto flex min-h-[40vh] max-w-xl flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-semibold">This saved chat is unavailable</h1>
        <p className="text-muted-foreground">It may have expired or this browser could not read its saved history.</p>
        <Link href="/chat" className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Start a new chat</Link>
      </section>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <ChatInterface key={conversationId} conversationId={conversationId} />
    </div>
  );
}

export default function ChatConversationPage({
  params,
}: ChatConversationPageProps) {
  const { id } = use(params);

  return (
    <Suspense fallback={<ChatSkeleton />}>
      <ChatConversationContent conversationId={id} />
    </Suspense>
  );
}
