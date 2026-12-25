import type { PetController, PetState } from "@hkgonebad/pet/behavior";
import { mountRig } from "@hkgonebad/pet/rig";
import { useEffect, useId, useRef, type CSSProperties } from "react";
import skin from "./robot.json";
import { trickTime, isTrick, splitLogo, strokeMoves } from "./motion";
import styles from "./PetArt.module.css";
import Tux from "./Tux";

const moves = {
  wave: "wave",
  curious: "look",
  happy: "happy",
  sleepy: "rest",
  play: "dance",
  surprised: "shy",
  reading: "look",
  walk: "walk",
  thinking: "thinking",
};
export type PetMood = keyof typeof moves | keyof typeof trickTime | "idle" | "throw";

const body = {
  ...skin,
  id: "robot-body",
  parts: skin.parts.map((part) =>
    part.shape === "ellipse" ? { ...part, attrs: { ...part.attrs, opacity: 1, rx: 7.8, ry: 11.5 } } : part
  ),
};

type Props = { pet: PetController; state: PetState; mood: PetMood; letter: string };

function Mark({ pet, state, mood, letter }: Props) {
  const juggle = state.appearance === "tux";
  const host = useRef<HTMLSpanElement>(null);
  const prefix = useId();
  const art = useRef<ReturnType<typeof splitLogo> | null>(null);
  useEffect(() => {
    if (!host.current) return;
    let previousZone = "";
    const rig = mountRig(host.current, body, {
      pet,
      interactive: !juggle,
      onPoint: ({ zone }) => {
        if (zone && zone !== previousZone && pet.getSnapshot().auto) pet.hover(zone);
        previousZone = zone;
      },
    });
    rig.element.setAttribute("viewBox", "0 18 200 200");
    art.current = splitLogo(rig.element, prefix);
    art.current?.eyes.style.setProperty("--pupil", `url(#${prefix}shine)`);
    return () => {
      art.current = null;
      rig.destroy();
    };
  }, [pet, prefix, juggle]);

  const still = state.reducedMotion || state.paused || state.suspended || state.dragging;
  const move = isTrick(mood) ? mood : state.phase !== "idle" ? state.phase : state.action;
  const version = isTrick(mood) ? 0 : state.actionVersion;

  useEffect(() => {
    if (!art.current || !move || still || !art.current.pieces[0]?.animate) return;
    const { pieces, eyes } = art.current;
    const duration = isTrick(move)
      ? trickTime[move]
      : (skin.actions[move as keyof typeof skin.actions]?.duration ?? 1200);
    const frames = strokeMoves(
      juggle ? "juggle" : move,
      move === "juggle" ? "" : letter,
      (version + Math.floor(Math.random() * 48)) % 48
    );
    const animations = pieces.map((piece, i) =>
      piece.animate(
        { transform: frames[i] },
        {
          duration,
          easing: "ease-in-out",
          iterations: state.phase === "idle" || isTrick(move) ? 1 : Infinity,
        }
      )
    );
    if (!juggle && (move === "arrive" || move === "letter")) {
      for (const [i, eye] of [...eyes.children].entries()) {
        const open = "scale(1)";
        const closed = "scale(0)";
        animations.push(
          eye.animate(
            move === "arrive"
              ? [
                  { transform: closed },
                  { transform: closed, offset: 0.53 + i * 0.035 },
                  { transform: "scale(1.3)", offset: 0.61 + i * 0.035 },
                  { transform: open, offset: 0.7 },
                  { transform: open },
                ]
              : [
                  { transform: open },
                  { transform: closed, offset: 0.12 },
                  { transform: closed, offset: 0.86 },
                  { transform: open },
                ],
            { duration, easing: "ease-in-out" }
          )
        );
      }
    }
    return () => {
      for (const animation of animations) animation.cancel();
    };
  }, [move, letter, still, version, state.phase, juggle]);

  return (
    <span ref={host} className={styles.mark}>
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <radialGradient id={prefix + "shine"} cx=".33" cy=".28" r=".75">
            <stop offset=".18" stopColor="white" />
            <stop offset=".25" stopColor="#293045" />
            <stop offset="1" stopColor="#090912" />
          </radialGradient>
        </defs>
      </svg>
    </span>
  );
}

export default function PetArt(props: Props) {
  const { pet, state, mood } = props;
  useEffect(() => {
    pet.setClips({
      ...skin.actions,
      rest: { duration: skin.actions.rest.duration, repeat: false },
      thinking: { duration: skin.actions.thinking.duration, repeat: false },
      talking: { duration: skin.actions.talking.duration, repeat: false },
      shades: { duration: 1800, repeat: false },
    });
  }, [pet]);

  useEffect(() => {
    if (Object.hasOwn(moves, mood)) pet.act(moves[mood as keyof typeof moves]);
  }, [mood, pet]);

  const tux = state.appearance === "tux";
  return (
    <span aria-hidden="true" className={styles.art} data-mood={mood}>
      {tux ? (
        mood === "letter" || mood === "juggle" ? (
          <span
            key={mood + props.letter}
            className={styles.performance}
            style={{ "--trick-time": `${trickTime[mood]}ms` } as CSSProperties}
          >
            <span className={styles.performer}>
              <Tux state={state} presenting />
            </span>
            <span className={styles.juggled}>
              <Mark {...props} />
            </span>
          </span>
        ) : (
          <Tux state={state} />
        )
      ) : (
        <Mark {...props} />
      )}
    </span>
  );
}
