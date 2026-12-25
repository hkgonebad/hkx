"use client";

import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEasterEggs } from "@/contexts/EasterEggContext";
import styles from "./Portrait.module.css";
import {
  directionForPointer,
  portraitCell,
  updateTurn,
  turnProgress,
  turnPauseMs,
  type PortraitDirection,
  type TurnState,
} from "./portrait";

const ProfilePic = ({ onTurn }: { onTurn: (direction: number) => void }) => {
  const containerRef = useRef<HTMLButtonElement>(null);
  const sprite = useRef<HTMLSpanElement>(null);
  const [circle, setCircle] = useState(0);
  const [hovering, setHovering] = useState(false);
  const [showGlasses, setShowGlasses] = useState(false);
  const taps = useRef<number[]>([]);
  const touch = useRef(false);
  const { completeEgg, warmEgg } = useEasterEggs();
  const router = useRouter();
  const leaving = useRef(false);

  function enterRabbitHole() {
    if (leaving.current) return;
    leaving.current = true;
    completeEgg("rabbit_hole");
    router.push("/rickroll");
  }

  function toggleShades(countTap = false) {
    if (countTap) {
      const now = Date.now();
      taps.current = [...taps.current.filter((t) => now - t < 1000), now];
      if (taps.current.length === 3) return enterRabbitHole();
      if (taps.current.length === 2) warmEgg("rabbit_hole");
    } else taps.current = [];
    setHovering(false);
    if (!showGlasses) completeEgg("cool_shades");
    setShowGlasses(!showGlasses);
  }

  useEffect(() => {
    if (!hovering) return;
    warmEgg("cool_shades");
    const timer = setTimeout(() => {
      setShowGlasses(true);
      completeEgg("cool_shades");
    }, 2000);
    return () => clearTimeout(timer);
  }, [hovering, completeEgg, warmEgg]);

  const onCircle = useEffectEvent((progress: number, wave: boolean) => {
    setCircle(Math.trunc(progress * 100 + Math.sign(progress) * 1e-8));
    if (wave) {
      onTurn(Math.sign(progress));
      warmEgg("rabbit_hole");
      router.prefetch("/rickroll");
    }
    if (Math.abs(progress) === 1) enterRabbitHole();
  });

  useEffect(() => {
    let frame = 0;
    let reset: ReturnType<typeof setTimeout>;
    let turn: TurnState | null = null;
    let face: PortraitDirection = "front";
    let pending: MouseEvent[] = [];
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function clear() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      pending = [];
      clearTimeout(reset);
      if (turn) onCircle(0, false);
      turn = null;
    }
    function show(target: PortraitDirection) {
      if (target === face || !sprite.current) return;
      face = target;
      sprite.current.dataset.pose = portraitCell(target);
    }
    const move = (event: MouseEvent | PointerEvent) => {
      if (event.buttons || leaving.current || ("pointerType" in event && event.pointerType === "touch")) return;
      clearTimeout(reset);
      const samples = "getCoalescedEvents" in event ? event.getCoalescedEvents?.() : null;
      if (samples?.length) pending.push(...samples.slice(-48));
      const last = pending.at(-1);
      if (!last || last.clientX !== event.clientX || last.clientY !== event.clientY) pending.push(event);
      if (pending.length > 48) pending = pending.slice(-48);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const points = pending;
        pending = [];
        const current = points[points.length - 1];
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect || rect.bottom < 0 || rect.top > innerHeight) return clear();
        const x = current.clientX - rect.left - rect.width / 2;
        const y = current.clientY - rect.top - rect.height / 2;
        const radius = Math.hypot(x, y) / rect.width;
        const centre = motion.matches || radius < (face === "front" ? 0.14 : 0.11);
        show(centre ? "front" : directionForPointer(x, y, face));
        const previous = turnProgress(turn);
        for (const point of points) {
          const dx = point.clientX - rect.left - rect.width / 2;
          const dy = point.clientY - rect.top - rect.height / 2;
          const distance = Math.hypot(dx, dy) / rect.width;
          turn =
            distance < 0.43 || distance > 1.6 ? null : updateTurn(turn, Math.atan2(dy, dx), point.timeStamp);
          if (Math.abs(turnProgress(turn)) === 1) break;
        }
        const progress = turnProgress(turn);
        if (previous !== progress)
          onCircle(progress, Math.abs(previous) < 0.25 - 1e-8 && Math.abs(progress) >= 0.25 - 1e-8);
        if (turn) reset = setTimeout(clear, turnPauseMs);
      });
    };
    const rest = () => {
      clear();
      show("front");
      setHovering(false);
      setShowGlasses(false);
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType !== "touch" && !event.relatedTarget) rest();
    };
    const events = new window.AbortController();
    const { signal } = events;
    // Firefox with touch input can send mousemove alone. Paired events share a frame.
    window.addEventListener("mousemove", move, { passive: true, signal });
    window.addEventListener("pointermove", move, { passive: true, signal });
    window.addEventListener("pointerdown", clear, { signal });
    window.addEventListener("pointercancel", clear, { signal });
    window.addEventListener("blur", rest, { signal });
    window.addEventListener("pointerout", leave, { signal });
    document.addEventListener("visibilitychange", rest, { signal });
    motion.addEventListener?.("change", rest, { signal });
    document.addEventListener("scroll", clear, { capture: true, signal });
    return () => {
      events.abort();
      if (frame) cancelAnimationFrame(frame);
      clearTimeout(reset);
    };
  }, []);

  return (
    <button
      type="button"
      ref={containerRef}
      className="profilePic focus-visible:ring-brand-action relative flex size-[188px] items-center justify-center overflow-hidden rounded-full bg-gray-700 p-1 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      aria-label="Toggle robot glasses"
      aria-pressed={showGlasses}
      onPointerDown={(event) => {
        touch.current = event.pointerType === "touch";
      }}
      onClick={(event) => toggleShades(event.detail === 0 || touch.current)}
      onKeyDown={(event) => {
        if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setHovering(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        setHovering(false);
        setShowGlasses(false);
      }}
    >
      <div
        className="profileLoader bg-conic-gradient absolute inset-0 z-10 size-[188px] from-amber-500 from-0% transition-all duration-300 ease-in-out will-change-auto"
        style={{ "--progress": showGlasses || hovering ? 100 : 0 } as CSSProperties}
      />
      <div
        className="profileLoader profileRoll bg-conic-gradient absolute inset-0 z-20 size-[188px] from-red-500 from-0% transition-all duration-300 ease-in-out will-change-auto"
        style={
          {
            "--progress": Math.abs(circle),
            transform: circle < 0 ? "scaleX(-1)" : undefined,
          } as CSSProperties
        }
      />
      <span ref={sprite} aria-hidden="true" className={`${styles.sprite} absolute z-30 rounded-full`} />
      <Image
        src="/img/profile/thug.svg"
        width={313}
        height={73}
        alt=""
        aria-hidden="true"
        className={`pointer-events-none absolute top-20 left-1/2 z-40 h-auto w-[60px] -translate-x-1/2 transition-all duration-300 ease-in-out motion-reduce:transition-none ${
          showGlasses ? "translate-y-0 opacity-100" : "translate-y-20 opacity-0"
        }`}
      />
    </button>
  );
};

export default ProfilePic;
