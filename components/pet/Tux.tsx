import type { PetState } from "@hkgonebad/pet/behavior";
import styles from "./Tux.module.css";

type Props = { state: PetState; presenting?: boolean };

export default function Tux({ state, presenting }: Props) {
  const action = presenting ? "wave" : (state.action?.toLowerCase() ?? "");
  const frame =
    state.dragging || action === "shades"
      ? 5
      : action === "wave"
        ? 1
        : state.phase === "thinking" || action === "look" || action === "thinking"
          ? 2
          : state.phase === "talking" || action === "talking"
            ? 3
            : action === "happy" || action === "dance"
              ? 4
              : action === "walk"
                ? 6
                : 0;
  const walking = action === "walk" && !state.paused && !state.suspended && !state.reducedMotion;

  return (
    <span
      aria-hidden="true"
      className={`${styles.tux} ${walking ? styles.walking : ""} ${state.paused || state.suspended || state.reducedMotion ? styles.still : ""}`}
      style={
        { backgroundPosition: `${((frame % 4) * 100) / 3}% ${frame >= 4 ? 100 : 0}%` } as React.CSSProperties
      }
    />
  );
}
