"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Compass,
  Glasses,
  MessageCircle,
  Rabbit,
  Terminal,
  WandSparkles,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { Music2, Send } from "@/components/ui/icons";
import { useEasterEggs } from "@/contexts/EasterEggContext";
import { EASTER_EGG_CONFIG } from "@/lib/constants";
import { EGG_IDS, type EggId } from "@/lib/easter-eggs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import EasterEggProgress from "./EasterEggProgress";
import EasterEggRewardModal from "./EasterEggRewardModal";

const stamps: Record<EggId, LucideIcon> = {
  cool_shades: Glasses,
  rabbit_hole: Rabbit,
  never_gonna: Music2,
  explorer: Compass,
  conversationalist: MessageCircle,
  power_user: Terminal,
  lets_connect: Send,
  pet_trick: WandSparkles,
  pet_toss: Wind,
};

export default function EasterEggPopover() {
  const {
    state,
    completedCount,
    allCompleted,
    syncingProgress,
    progressError,
    retryProgress,
    showProgressPopover,
    setShowProgressPopover,
  } = useEasterEggs();
  const [active, setActive] = useState<EggId>(EGG_IDS[0]);
  const [hint, setHint] = useState(0);
  const [review, setReview] = useState(false);
  const [petHidden, setPetHidden] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const egg = EASTER_EGG_CONFIG.eggs[active];
  const found = state.eggs[active].completed;
  const hints = EASTER_EGG_CONFIG.hints[active];

  useEffect(() => {
    const read = (event: Event) => setPetHidden((event as CustomEvent).detail === true);
    window.addEventListener("portfolio:pet-visibility", read);
    return () => window.removeEventListener("portfolio:pet-visibility", read);
  }, []);

  return (
    <>
      <Popover open={showProgressPopover} onOpenChange={setShowProgressPopover}>
        <PopoverTrigger asChild>
          <button
            ref={trigger}
            type="button"
            className="focus-visible:outline-brand-action grid size-8 cursor-pointer place-items-center rounded-full bg-transparent transition-[filter] hover:drop-shadow-[0_0_5px_var(--brand-action)] focus-visible:outline-2 focus-visible:drop-shadow-[0_0_5px_var(--brand-action)] motion-reduce:transition-none"
            aria-label={`Easter eggs: ${completedCount} of ${EGG_IDS.length} found`}
          >
            <EasterEggProgress />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label="Easter egg hunt"
          collisionPadding={8}
          className="max-h-(--radix-popover-content-available-height) w-[min(19rem,calc(100vw-1rem))] overflow-y-auto p-0"
          onCloseAutoFocus={(event) => {
            if (review) event.preventDefault();
          }}
        >
          <div className="flex items-center justify-between border-b border-dashed px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold">Easter egg hunt</h2>
              <p className="text-muted-foreground text-xs">
                {allCompleted ? "That’s the whole collection." : "Pick a stamp for a clue."}
              </p>
            </div>
            <span className="text-brand-text font-mono text-sm tabular-nums">
              {String(completedCount).padStart(2, "0")} / {String(EGG_IDS.length).padStart(2, "0")}
            </span>
          </div>
          <div
            className="grid grid-cols-3 gap-1.5 px-3 py-2"
            style={{
              backgroundImage:
                "radial-gradient(color-mix(in srgb, currentColor 8%, transparent) 1px, transparent 1px)",
              backgroundSize: "8px 8px",
            }}
          >
            {EGG_IDS.map((id) => {
              const Icon = stamps[id];
              const done = state.eggs[id].completed;
              const item = EASTER_EGG_CONFIG.eggs[id];
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active === id}
                  aria-label={done ? `${item.name}, found` : `Discovery ${item.order}, not found`}
                  onClick={() => {
                    setActive(id);
                    setHint(0);
                  }}
                  className={`group hover:text-brand-text focus-visible:outline-brand-action relative grid h-12 cursor-pointer place-items-center rounded-lg border bg-transparent outline-offset-2 transition-colors focus-visible:outline-2 motion-reduce:transition-none ${active === id ? "border-brand-action text-brand-text" : "border-muted-foreground/35 text-muted-foreground border-dashed"}`}
                >
                  <span aria-hidden="true" className="absolute top-1 left-1.5 font-mono text-[10px]">
                    {String(item.order).padStart(2, "0")}
                  </span>
                  <Icon
                    className={`size-5 transition-[filter] group-hover:drop-shadow-[0_0_5px_var(--brand-action)] ${done ? "text-brand-text -rotate-12" : ""}`}
                    strokeWidth={1.6}
                  />
                  {done && <Check className="text-brand-text absolute right-1 bottom-1 size-3" />}
                </button>
              );
            })}
          </div>
          <section className="space-y-1 border-t border-dashed px-4 py-3" aria-live="polite">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-xs">
                {found ? egg.name : `Clue ${egg.order} · ${hint + 1}/${hints.length}`}
              </strong>
              {!found && (
                <button
                  type="button"
                  className="text-brand-text cursor-pointer text-xs hover:underline"
                  onClick={() => setHint((hint + 1) % hints.length)}
                >
                  {hint === hints.length - 1 ? "First clue" : "Another hint"}
                </button>
              )}
            </div>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {found ? egg.description : hints[hint].text}
            </p>
            {active === "explorer" && !found && (
              <p className="text-xs">
                {state.visitedRoutes.length} of {EASTER_EGG_CONFIG.requiredRoutes.length} stops
              </p>
            )}
            {petHidden && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 w-full"
                onClick={() => {
                  window.dispatchEvent(new Event("portfolio:pet-restore"));
                  setShowProgressPopover(false);
                }}
              >
                Bring Robot back
              </Button>
            )}
            {progressError && (
              <div className="mt-2 space-y-2">
                <p role="alert" className="text-destructive text-xs">
                  {progressError}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={syncingProgress}
                  onClick={() => void retryProgress()}
                >
                  Retry progress
                </Button>
              </div>
            )}
            {state.rewardClaimed ? (
              <p className="text-xs font-medium">Review requested</p>
            ) : (
              allCompleted &&
              !progressError && (
                <Button
                  className="mt-2 w-full"
                  size="sm"
                  disabled={syncingProgress}
                  onClick={() => {
                    setShowProgressPopover(false);
                    setReview(true);
                  }}
                >
                  Request reward review
                </Button>
              )
            )}
          </section>
        </PopoverContent>
      </Popover>
      {review && (
        <EasterEggRewardModal
          open
          onOpenChange={setReview}
          returnFocus={() => trigger.current?.focus()}
        />
      )}
    </>
  );
}
