"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useEasterEggs } from "@/contexts/EasterEggContext";
import type { PetMood } from "./PetArt";

type Props = { onMood: (mood: PetMood) => void; onClue?: (letters: string) => void };
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function shuffleLetters() {
  const letters = [...alphabet];
  for (let i = letters.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  return letters;
}

export default function PetTrick({ onMood, onClue }: Props) {
  const { beginEgg, finishEgg } = useEasterEggs();
  const [target, setTarget] = useState("");
  const [letters, setLetters] = useState<string[]>([]);
  const [answer, setAnswer] = useState("");
  const [started, setStarted] = useState(false);
  const [won, setWon] = useState(false);
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState("Getting a little trick ready…");
  const token = useRef<string | null>(null);
  const startedOnce = useRef(false);
  const ready = useRef<Promise<void> | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const start = useCallback(async () => {
    if (startedOnce.current) return;
    startedOnce.current = true;
    setWon(false);
    onClue?.("");
    setStarted(false);
    setAnswer("");
    setTarget("");
    setLetters([]);
    setBusy(true);
    try {
      const result = await beginEgg("pet_trick");
      if (!active.current) return;
      const sequence = result?.letters?.match(/^[A-Z]{3}$/)?.[0] ?? "";
      if (!result || new Set(sequence).size !== 3) {
        token.current = null;
        setStatus("The letters are hiding. Please try again.");
        setBusy(false);
        startedOnce.current = false;
        onMood("curious");
        return;
      }
      ready.current = new Promise((resolve) => setTimeout(resolve, 510));
      token.current = result.token;
      setTarget(sequence);
      setLetters(shuffleLetters());
      setStatus(`Remember these: ${[...sequence].join(" · ")}`);
      onClue?.(sequence);
      onMood("thinking");
    } catch {
      if (!active.current) return;
      setStatus("The trick could not load. Please try again.");
      startedOnce.current = false;
      onMood("curious");
    } finally {
      if (active.current) setBusy(false);
    }
  }, [beginEgg, onMood, onClue]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void start();
    });
    return () => {
      active = false;
    };
  }, [start]);

  const submit = async (sequence: string) => {
    if (busy || !token.current) return;
    setBusy(true);
    setStatus("Checking your magic…");
    onMood("thinking");
    try {
      await ready.current;
      const accepted = await finishEgg("pet_trick", token.current, sequence);
      if (!active.current) return;
      if (accepted) {
        setWon(true);
        setStatus("You got it! The robot is impressed.");
        onMood("happy");
        token.current = null;
      } else {
        setStatus("Couldn’t save that round. Try a new one.");
        token.current = null;
        setTarget("");
        startedOnce.current = false;
        setAnswer("");
        setStarted(false);
        onMood("curious");
      }
    } catch {
      if (!active.current) return;
      setStatus("Could not check that just now. Please try again.");
      setAnswer("");
      setStarted(false);
      onMood("curious");
    } finally {
      if (active.current) setBusy(false);
    }
  };

  const choose = (letter: string) => {
    if (busy || !target || answer.length >= target.length) return;
    onClue?.("");
    const next = answer + letter;
    setStarted(true);
    setAnswer(next);
    if (!target.startsWith(next)) {
      setStarted(false);
      setAnswer("");
      setStatus("Plot twist. Try that order again.");
      onMood("surprised");
    } else if (next === target) void submit(next);
    else
      setStatus(`${target.length - next.length} letter${target.length - next.length === 1 ? "" : "s"} left…`);
  };

  return (
    <div className="space-y-3">
      <fieldset
        className="flex min-h-10 items-center justify-center gap-2"
        aria-label={started ? "Your answer" : "Three clue letters"}
      >
        {target ? (
          [...target].map((letter, index) => (
            <span
              key={letter}
              className="border-border bg-muted/50 text-foreground grid size-9 place-items-center rounded-lg border font-mono text-base font-bold"
            >
              {started ? (answer[index] ?? "·") : letter}
            </span>
          ))
        ) : (
          <span className="text-muted-foreground text-sm">•••</span>
        )}
      </fieldset>
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy || !target || won}
          onClick={() => {
            setStatus(`Remember these: ${[...target].join(" · ")}`);
            onClue?.(target);
          }}
        >
          Replay clue
        </Button>
        {started && !busy && !won && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setAnswer("");
              onClue?.("");
              setStarted(false);
              setStatus("Fresh start. Take your time.");
              onMood("idle");
            }}
          >
            Try again
          </Button>
        )}
      </div>
      {!busy && (!target || won) ? (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            startedOnce.current = false;
            void start();
          }}
        >
          {won ? "Play again" : "Retry"}
        </Button>
      ) : (
        <fieldset className="grid grid-cols-6 gap-1.5" aria-label="Choose letters">
          {letters.map((letter) => (
            <Button
              key={letter}
              type="button"
              variant="outline"
              size="sm"
              className="h-8 min-w-0 px-0 font-mono font-semibold"
              disabled={busy || !target || (started && answer.length >= target.length)}
              onClick={() => choose(letter)}
            >
              {letter}
            </Button>
          ))}
        </fieldset>
      )}
      <p className="text-muted-foreground min-h-5 text-center text-xs" role="status" aria-live="polite">
        {status}
      </p>
    </div>
  );
}
