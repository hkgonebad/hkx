// Clockwise from the right, using only the eight original views.
const cells = ["right", "downright", "down", "downleft", "left", "upleft", "up", "upright"];
const directions = cells.length;
export type PortraitDirection = number | "front";
export const turnPauseMs = 250;
const lapMs = 1000;
const fullTurn = Math.PI * 2;
const requiredTurns = 4;
const laps = (radians: number) => Math.floor(Math.abs(radians) / fullTurn + 1e-8);
export type TurnState = {
  lastAngle: number;
  lastAt: number;
  radians: number;
  lapStartedAt: number;
  furthest: number;
};

export function directionForPointer(x: number, y: number, previous: PortraitDirection) {
  const angle = (Math.atan2(y, x) * directions) / fullTurn;
  if (previous !== "front") {
    // Keep the last pose for a few degrees either side of the boundary.
    const distance = Math.abs(angle - previous) % directions;
    if (Math.min(distance, directions - distance) < 0.56) return previous;
  }
  return (Math.round(angle) + directions) % directions;
}

export function portraitCell(direction: PortraitDirection) {
  return direction === "front" ? "front" : cells[direction];
}

export function updateTurn(turn: TurnState | null, angle: number, now: number): TurnState {
  const start = { lastAngle: angle, lastAt: now, radians: 0, lapStartedAt: now, furthest: 0 };
  if (!turn || now < turn.lastAt || now - turn.lastAt > turnPauseMs || now - turn.lapStartedAt > lapMs)
    return start;
  const diff = angle - turn.lastAngle;
  const delta = Math.atan2(Math.sin(diff), Math.cos(diff));
  if (Math.abs(delta) > Math.PI * 0.47) return start;

  // Allow a small wobble, but measure the whole reversal, even across many fine mouse samples.
  const radians = turn.radians + delta;
  const direction = Math.sign(turn.furthest || radians);
  if ((turn.furthest - radians) * direction > 0.15) return start;
  const furthest = Math.abs(radians) > Math.abs(turn.furthest) ? radians : turn.furthest;
  const lapStartedAt = laps(furthest) > laps(turn.furthest) ? now : turn.lapStartedAt;
  return { lastAngle: angle, lastAt: now, radians, furthest, lapStartedAt };
}

export function turnProgress(turn: TurnState | null) {
  if (!turn) return 0;
  if (laps(turn.radians) >= requiredTurns) return Math.sign(turn.radians);
  return turn.radians / (fullTurn * requiredTurns);
}
