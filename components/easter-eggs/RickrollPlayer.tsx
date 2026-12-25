"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useEasterEggs } from "@/contexts/EasterEggContext";
import { Button } from "@/components/ui/button";

declare global {
  interface Window {
    YT: YouTubeIframeAPI | undefined;
    onYouTubeIframeAPIReady: (() => void) | undefined;
  }
}

interface YouTubePlayer {
  getCurrentTime(): number;
  getDuration(): number;
  getPlaybackRate(): number;
  getPlayerState(): number;
  destroy(): void;
}

interface YouTubeIframeAPI {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      host: string;
      width: string;
      height: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady: () => void;
        onStateChange: (event: { data: number }) => void;
        onError: (event: { data: number }) => void;
      };
    }
  ) => YouTubePlayer;
  PlayerState: { PLAYING: number; ENDED: number; PAUSED: number; BUFFERING: number };
}

const VIDEO_ID = "dQw4w9WgXcQ";
const POLL_INTERVAL_MS = 2000;
const SEEK_TOLERANCE_SECONDS = 1;
const MAX_SAMPLE_GAP_SECONDS = 5;
const LOAD_TIMEOUT_MS = 15_000;

export default function RickrollPlayer() {
  const { completeEgg, isCompleted, warmEgg } = useEasterEggs();
  const playerRef = useRef<YouTubePlayer | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchedThroughRef = useRef(0);
  const awardedRef = useRef(false);
  const lastTimeRef = useRef<number | null>(null);
  const lastSampleAtRef = useRef<number | null>(null);
  const failedScriptRef = useRef<HTMLScriptElement | null>(null);
  const [completed, setCompleted] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [errorCode, setErrorCode] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [localRecoveryHref, setLocalRecoveryHref] = useState<string | null>(null);
  const alreadyDone = isCompleted("never_gonna");
  const latestCompletion = useRef({ alreadyDone, completeEgg, warmEgg });

  useEffect(() => {
    latestCompletion.current = { alreadyDone, completeEgg, warmEgg };
  }, [alreadyDone, completeEgg, warmEgg]);

  const resetSample = useCallback(() => {
    lastTimeRef.current = null;
    lastSampleAtRef.current = null;
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
    resetSample();
  }, [resetSample]);

  const sample = useCallback((player: YouTubePlayer) => {
    const current = player.getCurrentTime();
    const rate = player.getPlaybackRate();
    const now = performance.now();
    const previous = lastTimeRef.current;
    const sampledAt = lastSampleAtRef.current;
    lastTimeRef.current = Number.isFinite(current) ? current : null;
    lastSampleAtRef.current = now;

    if (
      !Number.isFinite(current) ||
      !Number.isFinite(rate) ||
      rate <= 0 ||
      rate > 1 ||
      previous === null ||
      sampledAt === null
    )
      return;

    // Long gaps cannot tell us whether playback continued or the visitor skipped ahead.
    const elapsed = Math.min((now - sampledAt) / 1000, MAX_SAMPLE_GAP_SECONDS);
    const delta = current - previous;
    if (
      delta > 0 &&
      previous <= watchedThroughRef.current + SEEK_TOLERANCE_SECONDS &&
      delta <= elapsed * rate + SEEK_TOLERANCE_SECONDS
    ) {
      watchedThroughRef.current = Math.max(watchedThroughRef.current, current);
    }
  }, []);

  const startPolling = useCallback(() => {
    const player = playerRef.current;
    if (!player || document.hidden || pollRef.current) return;

    if (!latestCompletion.current.alreadyDone) latestCompletion.current.warmEgg("never_gonna");
    lastTimeRef.current = player.getCurrentTime();
    lastSampleAtRef.current = performance.now();
    pollRef.current = setInterval(() => {
      const currentPlayer = playerRef.current;
      if (!currentPlayer || document.hidden) return;
      sample(currentPlayer);
    }, POLL_INTERVAL_MS);
  }, [sample]);

  const completeIfWatched = useCallback((player: YouTubePlayer) => {
    const duration = player.getDuration();
    if (
      Number.isFinite(duration) &&
      duration > 0 &&
      watchedThroughRef.current >= duration - SEEK_TOLERANCE_SECONDS &&
      !awardedRef.current &&
      !latestCompletion.current.alreadyDone
    ) {
      awardedRef.current = true;
      setCompleted(true);
      latestCompletion.current.completeEgg("never_gonna");
    }
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      if (loadError || !playerRef.current?.getPlayerState) return;
      if (document.hidden) {
        stopPolling();
      } else if (playerRef.current?.getPlayerState() === window.YT?.PlayerState.PLAYING) {
        startPolling();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [startPolling, stopPolling, loadError]);

  useEffect(() => {
    let active = true;
    let terminal = false;
    let playerCreated = false;
    let tag: HTMLScriptElement | null = null;
    const previousReady = window.onYouTubeIframeAPIReady;
    let ready: (() => void) | null = null;
    let onError: HTMLScriptElement["onerror"] = null;
    let previousScriptError: HTMLScriptElement["onerror"] = null;
    let timeout: ReturnType<typeof setTimeout> | null = null;

    const fail = () => {
      if (!active || terminal) return;
      terminal = true;
      if (timeout) clearTimeout(timeout);
      timeout = null;
      stopPolling();
      setLoading(false);
      setLoadError(true);
      if (tag && !window.YT?.Player) failedScriptRef.current = tag;
      if (process.env.NODE_ENV === "development" && window.location.hostname === "127.0.0.1") {
        setLocalRecoveryHref(`http://localhost:${window.location.port}/rickroll`);
      }
    };

    const cleanup = () => {
      active = false;
      if (ready && window.onYouTubeIframeAPIReady === ready) {
        window.onYouTubeIframeAPIReady = previousReady;
      }
      if (tag && onError && tag.onerror === onError) tag.onerror = previousScriptError;
      stopPolling();
      if (timeout) clearTimeout(timeout);
      playerRef.current?.destroy();
      playerRef.current = null;
    };

    function createPlayer() {
      const youtube = window.YT;
      if (!active || terminal || playerCreated || !containerRef.current || !youtube) return;
      playerCreated = true;
      try {
        const host = containerRef.current;
        host.replaceChildren();
        const target = document.createElement("div");
        target.className = "h-full w-full";
        host.append(target);
        playerRef.current = new youtube.Player(target, {
          videoId: VIDEO_ID,
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 0,
            controls: 1,
            playsinline: 1,
            disablekb: 0,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (!active || terminal) return;
              if (timeout) clearTimeout(timeout);
              setLoading(false);
            },
            onStateChange: (event) => {
              if (!active || terminal) return;
              if (event.data === youtube.PlayerState.PLAYING) {
                if (document.hidden) resetSample();
                else startPolling();
              } else {
                const player = playerRef.current;
                const { PAUSED, BUFFERING, ENDED } = youtube.PlayerState;
                if (player && !document.hidden && [PAUSED, BUFFERING, ENDED].includes(event.data)) {
                  sample(player);
                  if (event.data === ENDED) completeIfWatched(player);
                }
                stopPolling();
              }
            },
            onError: (event) => {
              if (!active || terminal) return;
              setErrorCode(Number.isFinite(event.data) ? event.data : null);
              fail();
            },
          },
        });
      } catch {
        fail();
      }
    }

    if (retry > 0 && failedScriptRef.current && !window.YT?.Player) {
      failedScriptRef.current.remove();
      failedScriptRef.current = null;
    }

    timeout = setTimeout(fail, LOAD_TIMEOUT_MS);
    if (window.YT?.Player) {
      createPlayer();
    } else {
      tag = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
      const appendTag = !tag;
      if (!tag) {
        tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
      }
      const currentTag = tag;
      previousScriptError = currentTag.onerror;
      onError = (event) => {
        try {
          previousScriptError?.call(currentTag, event, undefined, undefined, undefined);
        } finally {
          fail();
        }
      };
      ready = () => {
        if (!active || terminal) return;
        try {
          previousReady?.();
        } finally {
          createPlayer();
        }
      };
      window.onYouTubeIframeAPIReady = ready;
      tag.onerror = onError;
      if (appendTag) document.head.appendChild(tag);
    }

    return cleanup;
  }, [completeIfWatched, resetSample, retry, sample, startPolling, stopPolling]);

  return (
    <div className="relative w-full" data-pet-obstacle="video">
      <div
        className={`relative aspect-video min-h-[200px] w-full overflow-hidden rounded-lg ${loading ? "bg-muted" : ""}`}
      >
        <div ref={containerRef} className="absolute inset-0 h-full w-full" />
      </div>
      {loading && (
        <p role="status" className="text-muted-foreground mt-3 text-center text-sm">
          Loading video…
        </p>
      )}
      {loadError && (
        <div role="alert" className="text-destructive mt-3 text-center text-sm">
          <p>Video could not be loaded{errorCode === null ? "." : ` (YouTube error ${errorCode}).`}</p>
          <p className="text-muted-foreground mt-1">
            You can open the video on YouTube or try the player again.
          </p>
          <div className="mt-2 flex justify-center gap-2">
            <a
              href={`https://www.youtube.com/watch?v=${VIDEO_ID}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center rounded-md border px-3 text-sm"
            >
              Watch on YouTube
            </a>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadError(false);
                setErrorCode(null);
                setLoading(true);
                setRetry((value) => value + 1);
              }}
            >
              Retry video
            </Button>
          </div>
          {localRecoveryHref && (
            <p className="text-muted-foreground mt-2 text-xs">
              If the embed is blocked, try{" "}
              <a className="underline" href={localRecoveryHref}>
                the localhost player
              </a>
              . Progress is separate on this address.
            </p>
          )}
        </div>
      )}
      {(completed || alreadyDone) && (
        <p role="status" className="text-primary mt-3 text-center text-sm font-medium">
          {alreadyDone
            ? "Video complete. Progress saved."
            : "Video complete. Check the egg menu for saved progress."}
        </p>
      )}
    </div>
  );
}
