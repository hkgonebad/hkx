"use client";

import { usePet } from "@hkgonebad/pet/react";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { useEasterEggs } from "@/contexts/EasterEggContext";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import PetArt, { type PetMood } from "./PetArt";
import skin from "./robot.json";
import { trickTime, isTrick } from "./motion";
import PetTrick from "./PetTrick";
import { petSpot } from "./placement";
import styles from "./Companion.module.css";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import PetMenu from "./PetMenu";

const appearances = ["robot", "tux"];
const behavior = {
  actions: skin.behavior.actions,
  idleAfterMs: 0,
  idleActions: ["look", "wave", "dance", "shy", "happy", "walk"].map((action) => ({
    action,
    cooldownMs: 6000,
  })),
  hover: { head: "look", feet: "walk", hands: "wave" },
};
const pages: Record<string, [string, PetMood]> = {
  "": ["Home sweet homepage.", "wave"],
  about: ["I know the guy. We share initials.", "curious"],
  projects: ["Some of my best work involves two letters.", "happy"],
  blogs: ["I’m here for the footnotes.", "reading"],
  chat: ["Luna does the talking. I do the eyebrows.", "wave"],
  privacy: ["I keep my eyes on this tab.", "reading"],
  rickroll: ["I knew where that link went.", "surprised"],
};

export default function Companion() {
  const path = usePathname();
  const section = path.split("/")[1];
  const [line, pose] = pages[section] ?? ["A little lost? Same.", "surprised"];
  const { pet, state } = usePet({ appearances, storageKey: "portfolio-public-pet", behavior });
  const { beginEgg, finishEgg } = useEasterEggs();
  const [letter, setLetter] = useState("H");
  const [playing, setPlaying] = useState(false);
  const [clue, setClue] = useState({ letters: "", round: 0 });
  const showClue = useCallback((letters: string) => {
    setClue((prev) => ({ letters, round: prev.round + 1 }));
  }, []);
  const [mood, setMood] = useState<PetMood>("arrive");
  const [throwing, setThrowing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const handle = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const step = useRef(0);
  const parked = useRef<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const throwTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const jump = useRef<Animation | null>(null);
  const lastRoute = useRef<string | null>(null);
  const still = state.reducedMotion || state.paused || state.suspended;
  const building = isTrick(mood);
  const performing = useEffectEvent(() => building);

  useEffect(() => {
    if (!playing || still || !clue.letters) return;
    const next = setTimeout(() => {
      setClue((current) => (current === clue ? { ...current, letters: current.letters.slice(1) } : current));
    }, trickTime.letter);
    return () => clearTimeout(next);
  }, [playing, still, clue]);

  const react = useCallback((next: PetMood, duration = 1250) => {
    clearTimeout(timer.current);
    setMood(next);
    timer.current = setTimeout(() => setMood("idle"), isTrick(next) ? trickTime[next] : duration);
  }, []);

  const position = useCallback(() => {
    const button = handle.current;
    const current = pet.getSnapshot();
    if (!button || current.dragging || drag.current) return;
    const drop = parked.current ?? undefined;
    const spot = petSpot(button, current.side, step.current, drop);
    pet.place(spot);
    return spot;
  }, [pet]);

  const walk = useCallback(
    (switchSides = false) => {
      const current = pet.getSnapshot();
      if (current.dragging || !handle.current || drag.current) return;
      parked.current = null;
      step.current++;
      if (switchSides) {
        const fromLeft = (current.position?.x ?? 0) + handle.current.offsetWidth / 2 < window.innerWidth / 2;
        pet.dock(fromLeft ? "right" : "left");
      }
      position();
      react("walk", 1000);
    },
    [pet, position, react]
  );

  useEffect(() => {
    const restore = () => {
      parked.current = null;
      pet.setHidden(false);
      react("arrive");
    };
    const chat = (event: Event) => {
      const phase = (event as CustomEvent).detail;
      pet.setPhase(phase === "talking" || phase === "thinking" ? phase : "idle");
      if (phase === "error") react("surprised");
    };
    window.addEventListener("portfolio:pet-restore", restore);
    window.addEventListener("portfolio:chat", chat);
    return () => {
      clearTimeout(timer.current);
      clearTimeout(throwTimer.current);
      window.removeEventListener("portfolio:pet-restore", restore);
      window.removeEventListener("portfolio:chat", chat);
    };
  }, [pet, react]);

  useEffect(() => {
    const content = section === "chat" ? ".chat-frame" : "#main-content";
    window.dispatchEvent(new CustomEvent("portfolio:pet-visibility", { detail: state.hidden }));
    if (state.hidden || playing || menuOpen) return;
    let resizeFrame = 0;
    const resize = new ResizeObserver(() => {
      if (resizeFrame) return;
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = 0;
        position();
      });
    });
    const refresh = () => {
      resize.disconnect();
      for (const node of document.querySelectorAll(`.topBar, aside, ${content}, [data-pet-obstacle]`)) {
        resize.observe(node);
      }
      return position();
    };
    let hasArrow = !!document.querySelector('[data-pet-obstacle="scrolltop"]');
    refresh();
    const obstacles = new MutationObserver(() => {
      const current = pet.getSnapshot();
      const from = current.position;
      const spot = refresh();
      const art = handle.current?.firstElementChild;
      const visible = !!document.querySelector('[data-pet-obstacle="scrolltop"]');
      if (hasArrow === visible) return;
      hasArrow = visible;
      if (!from || !spot || !art?.animate || still || parked.current || handle.current?.disabled) return;
      const dx = from.x - spot.x;
      const dy = from.y - spot.y;
      if (Math.abs(dx) > 60 || (!spot.onArrow && Math.abs(dy) < 8)) return;
      // Animate only the artwork. The arrow stays clickable throughout the leap.
      jump.current?.cancel();
      const start = `translate(${dx}px, ${dy}px)`;
      const falling = dy < -160;
      jump.current = art.animate(
        [
          { transform: start },
          {
            transform: `${start} translateY(4px) rotate(-5deg)`,
            offset: 0.12,
            easing: falling ? "ease-in" : "ease-out",
          },
          {
            transform: `translate(-18px, ${falling ? dy * 0.64 : Math.min(dy, 0) - 25}px) rotate(-17deg)`,
            offset: 0.5,
            easing: falling ? "linear" : "ease-in",
          },
          { transform: "translateY(2px) rotate(6deg)", offset: 0.8 },
          { transform: "translateY(-4px) rotate(-2deg)", offset: 0.91 },
          { transform: "none" },
        ],
        { duration: visible || falling ? 700 : 520 }
      );
      const leap = jump.current;
      const finish = () => {
        if (jump.current !== leap) return;
        art.removeAttribute("data-jumping");
        if (leap.playState === "finished") position();
      };
      art.setAttribute("data-jumping", "");
      leap.onfinish = leap.oncancel = finish;
    });
    obstacles.observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-pet-obstacle"],
    });
    let settle: ReturnType<typeof setTimeout>;
    const scroll = () => {
      clearTimeout(settle);
      settle = setTimeout(position, 150);
    };
    document.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", position);
    window.visualViewport?.addEventListener("resize", position);
    return () => {
      cancelAnimationFrame(resizeFrame);
      resize.disconnect();
      obstacles.disconnect();
      jump.current?.cancel();
      clearTimeout(settle);
      document.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("resize", position);
    };
  }, [state.hidden, section, position, playing, menuOpen, still, pet]);

  useEffect(() => {
    const run = requestAnimationFrame(() => {
      const current = pet.getSnapshot();
      if (lastRoute.current === path) return;
      setPlaying(false);
      setMenuOpen(false);
      const page = section === "chat" ? section : path.split("/")[2] || section || "home";
      const initial = page[0].toUpperCase();
      setLetter(/^[A-Z]$/.test(initial) ? initial : "H");
      if (!lastRoute.current) react("arrive");
      else if (!current.paused && !current.reducedMotion && current.auto) {
        if (!parked.current) {
          step.current++;
          position();
        }
        react(current.appearance === "tux" && step.current % 2 === 0 ? pose : "letter");
      }
      lastRoute.current = path;
    });
    return () => cancelAnimationFrame(run);
  }, [path, section, pose, pet, react, position]);

  useEffect(() => {
    const button = handle.current;
    if (!button || state.hidden || still || playing || throwing || state.dragging || state.phase !== "idle")
      return;
    let activity = Date.now();
    let previous = activity;
    let asleep = false;
    function wake() {
      activity = Date.now();
      if (asleep && !performing()) react("wave");
      asleep = false;
    }
    function click(e: MouseEvent) {
      if (
        !(e.target instanceof Element) ||
        button?.contains(e.target) ||
        e.target.closest("input,textarea,[role=dialog],[role=menu],[contenteditable]")
      )
        return;
      wake();
      if (performing() || activity - previous < 450) return;
      previous = activity;
      react(e.target.closest("a") ? "curious" : "happy", 800);
    }
    function read() {
      wake();
      if (performing() || activity - previous < 2200) return;
      previous = activity;
      react("reading");
    }
    let play: ReturnType<typeof setTimeout>;
    let movesBeforeTrick = 0;
    const tux = state.appearance === "tux";
    function schedule() {
      if (!button || !state.auto) return;
      const delay = !tux
        ? 12_000
        : movesBeforeTrick === 0
          ? 5000 + Math.random() * 4000
          : 9000 + Math.random() * 5000;
      play = setTimeout(() => {
        if (
          !performing() &&
          jump.current?.playState !== "running" &&
          !button.matches('[aria-expanded="true"]') &&
          !document.activeElement?.matches("input, textarea, [contenteditable], [role=textbox]") &&
          !document.querySelector("[role=dialog][data-state=open]")
        ) {
          if (Date.now() - activity > 35_000) {
            if (!asleep) react("sleepy", 5500);
            asleep = true;
          } else if (tux && movesBeforeTrick === 0) {
            movesBeforeTrick = Math.random() < 0.5 ? 1 : 2;
            react("juggle");
          } else {
            if (tux) movesBeforeTrick--;
            if (
              parked.current ||
              button.matches(":hover, :focus-visible") ||
              (step.current % 3 === 2 && Math.random() < 0.5)
            )
              pet.surprise();
            else walk(step.current % 4 === 3);
          }
        }
        schedule();
      }, delay);
    }
    schedule();
    window.addEventListener("pointermove", wake, { passive: true });
    window.addEventListener("click", click);
    document.addEventListener("scroll", read, true);
    return () => {
      clearTimeout(play);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("click", click);
      document.removeEventListener("scroll", read, true);
    };
  }, [
    playing,
    still,
    state.auto,
    state.appearance,
    state.dragging,
    state.phase,
    state.hidden,
    throwing,
    pet,
    react,
    walk,
  ]);

  function toss() {
    clearTimeout(timer.current);
    setThrowing(true);
    const round = beginEgg("pet_toss");
    throwTimer.current = setTimeout(
      () => {
        pet.setHidden(true);
        setThrowing(false);
        setMood("idle");
        void round.then((task) => {
          if (task) void finishEgg("pet_toss", task.token);
        });
      },
      still ? 0 : 500
    );
  }

  function movePet(event: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    if (!start || !event.isPrimary) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (!start.moved && Math.hypot(x, y) < 6) return;
    if (!start.moved) {
      jump.current?.cancel();
      start.moved = true;
      react("idle");
      pet.drag(true);
    }
    pet.place({ x: start.left + x, y: start.top + y });
  }

  function drop(event: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    if (!start || !event.isPrimary) return;
    drag.current = null;
    if (!start.moved) {
      // WebKit can skip click after a captured touch.
      if (event.type === "pointerup") setMenuOpen(!menuOpen);
      return;
    }
    pet.drag(false);
    const { clientX: x, clientY: y } = event;
    if (event.type === "pointercancel") {
      pet.place({ x: start.left, y: start.top });
      return;
    }
    if (Math.min(x, y, innerWidth - x, innerHeight - y) < 16) {
      toss();
      return;
    }
    parked.current = { x: start.left + x - start.x, y: start.top + y - start.y };
    position();
    const target = document.elementsFromPoint(x, y).find((node) => !event.currentTarget.contains(node));
    react(target?.closest("a, button, img") ? "happy" : target?.closest("article") ? "reading" : "surprised");
  }

  function choose(action: string) {
    if (action === "letter-trick") {
      showClue("");
      setPlaying(true);
    } else if (action === "change-outfit") {
      pet.setAppearance(state.appearance === "robot" ? "tux" : "robot");
      react(state.appearance === "robot" ? "wave" : "arrive");
    } else if (action === "throw-away") toss();
    else if (action === "switch-sides") walk(true);
    else if (action === "toggle-auto") pet.setAuto(!state.auto);
    else if (action === "toggle-pause") pet.setPaused(!state.paused);
    else if (action === "reset-mood") pet.settle();
    else if (action === "reset-position") {
      step.current = 0;
      parked.current = null;
      pet.dock("right");
      position();
    } else if (action === "surprise") pet.surprise();
    else if (action === "walk") walk();
    else if (action === "build-body") react("arrive");
    else if (action === "spell-a-letter") {
      setLetter(String.fromCharCode(65 + Math.floor(Math.random() * 26)));
      react("letter");
    } else {
      react("idle");
      pet.act(action);
    }
  }

  if (state.hidden) return null;
  const showing = playing && !still && !!clue.letters;
  const resting = mood === "juggle" && (!state.auto || state.dragging || state.phase !== "idle" || playing);
  const face = still ? "idle" : throwing ? "throw" : showing ? "letter" : resting ? "idle" : mood;
  const art = <PetArt pet={pet} state={state} mood={face} letter={showing ? clue.letters[0] : letter} />;
  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen} modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            ref={handle}
            className={styles.handle}
            type="button"
            aria-label="Play with robot"
            disabled={throwing}
            data-walking={face === "walk" || undefined}
            style={
              {
                visibility: state.position && !playing ? "visible" : "hidden",
                transform: `translate3d(${state.position?.x ?? 0}px, ${state.position?.y ?? 0}px, 0)`,
              } as CSSProperties
            }
            onClick={(event) => {
              if (event.detail === 0) setMenuOpen(!menuOpen);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenuOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                event.preventDefault();
                setMenuOpen(true);
              }
            }}
            onPointerEnter={() => {
              if (!still && !building && !throwing && mood !== "walk") react("curious");
            }}
            onPointerDown={(e) => {
              // Wait for release so a drag never opens the dropdown.
              e.preventDefault();
              if (!e.isPrimary || e.button !== 0 || e.ctrlKey) return;
              const { left, top } = e.currentTarget.getBoundingClientRect();
              drag.current = { x: e.clientX, y: e.clientY, left, top, moved: false };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={movePet}
            onPointerUp={drop}
            onPointerCancel={drop}
            onLostPointerCapture={drop}
          >
            {!playing && art}
          </button>
        </DropdownMenuTrigger>
        <PetMenu state={state} onChoose={choose} line={line} />
      </DropdownMenu>
      <Dialog open={playing} onOpenChange={setPlaying}>
        <DialogContent
          className="max-w-xs gap-3 sm:max-w-xs"
          onCloseAutoFocus={(event) => {
            if (!handle.current) return;
            event.preventDefault();
            requestAnimationFrame(position);
            handle.current.focus({ preventScroll: true });
          }}
        >
          <div className="flex items-center gap-2">
            <div key={showing ? clue.round : 0} className="size-24 shrink-0">
              {playing && art}
            </div>
            <div className="space-y-1">
              <DialogTitle>Letter trick</DialogTitle>
              <DialogDescription>Remember the letters, then pick them in order.</DialogDescription>
            </div>
          </div>
          {playing && <PetTrick onMood={react} onClue={showClue} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
