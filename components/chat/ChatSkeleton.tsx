export default function ChatSkeleton() {
  return (
    <div className="chat-frame">
      {/* Messages Area */}
      <div className="mx-auto min-h-0 w-full max-w-3xl flex-1 space-y-6 overflow-hidden px-4 py-6">
        {/* Welcome skeleton */}
        <div className="py-12 text-center">
          {/* Title skeleton */}
          <div className="mx-auto mb-2 h-7 w-64 animate-pulse rounded bg-muted"></div>

          {/* Description skeleton */}
          <div className="mx-auto mb-6 h-5 w-80 max-w-md animate-pulse rounded bg-muted"></div>

          {/* Suggested prompts skeleton */}
          <div className="mx-auto mt-6 flex flex-wrap justify-center gap-2">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-8 w-40 animate-pulse rounded-md bg-muted"
              ></div>
            ))}
          </div>
        </div>
      </div>

      {/* Input Area Skeleton */}
      <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
        <div className="bg-muted h-12 w-full animate-pulse rounded-lg"></div>
      </div>
    </div>
  );
}
