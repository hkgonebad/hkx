// app/chat/page.tsx
"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import ChatInterface from "@/components/chat/ChatInterface";
import ChatSkeleton from "@/components/chat/ChatSkeleton";
import { trackPageView } from "@/lib/analytics";
import { takeChatHandoff } from "@/lib/chat-handoff";
import { MAX_SINGLE_MESSAGE_CHARS } from "@/lib/chat-security";
import type { Experience } from "@/types/experience";


async function fetchExperienceBySlug(slug: string): Promise<Experience | null> {
  try {
    const response = await fetch(`/api/experience/${slug}`);
    if (!response.ok) {
      return null;
    }
    return await response.json();
  } catch (error) {
    console.error("Error fetching experience:", error);
    return null;
  }
}

function ChatContent() {
  const searchParams = useSearchParams();
  const draft = searchParams.get("q")?.slice(0, MAX_SINGLE_MESSAGE_CHARS);
  const context = searchParams.get("context");
  const referrer = searchParams.get("ref") || undefined;
  return <ChatRoute key={JSON.stringify([context, draft, referrer])} draft={draft} context={context} referrer={referrer} />;
}

function ChatRoute({ draft, context, referrer }: { draft?: string; context: string | null; referrer?: string }) {
  const [experienceData, setExperienceData] = useState<Experience | null>(null);
  const [experienceLoaded, setExperienceLoaded] = useState(false);
  const [handoff, setHandoff] = useState<ReturnType<typeof takeChatHandoff>>(null);
  useEffect(() => {
    const pending = takeChatHandoff();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read the one-time browser handoff after hydration.
    if (pending && !draft && !context) setHandoff(pending);
  }, [context, draft]);

  // Track page view
  useEffect(() => {
    trackPageView("/chat");
  }, []);

  useEffect(() => {
    if (context?.startsWith("experience:")) {
      const slug = context.replace("experience:", "");
      let cancelled = false;
      fetchExperienceBySlug(slug).then((data) => {
        if (!cancelled) {
          setExperienceData(data);
          setExperienceLoaded(true);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [context]);

  const loading =
    !!context?.startsWith("experience:") && !experienceLoaded;

  if (loading) {
    return <ChatSkeleton />;
  }

  return (
    <div className="flex h-full flex-col">
      <ChatInterface
        initialMessage={draft || context ? undefined : handoff?.message}
        initialDraft={draft}
        experienceData={experienceData}
        referrer={handoff?.from404 ? "404" : referrer}
      />
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<ChatSkeleton />}>
      <ChatContent />
    </Suspense>
  );
}
