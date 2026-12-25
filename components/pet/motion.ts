import { letterStrokes } from "./letters";

// Each cut follows the starter skin's path coordinates.
const cuts = [
  { id: "left", clip: "-1,0 25,0 25,92 -1,92", pivot: [12, 46], home: [54, 101, 0], length: 88 },
  { id: "right", clip: "31,0 57,0 57,92 31,92", pivot: [44, 46], home: [144, 101, 0], length: 88 },
  { id: "bar", clip: "63,32 155,32 155,98 63,98", pivot: [109, 65], home: [99, 101, 0], length: 90 },
  { id: "boot", clip: "-1,-1 25,-1 25,37 -1,37", pivot: [12, 18], home: [72, 157, 7], length: 36 },
  { id: "shoe", clip: "-1,-1 25,-1 25,37 -1,37", pivot: [12, 18], home: [126, 157, -7], length: 36 },
  { id: "elbow", clip: "31,-1 51,-1 51,39 31,39", pivot: [41, 19], home: [165, 112, -20], length: 38 },
  { id: "hand", clip: "31,-1 51,-1 51,39 31,39", pivot: [41, 19], home: [33, 112, 20], length: 38 },
];

export const trickTime = { arrive: 3300, letter: 1550, juggle: 2350 };
export function isTrick(move: string): move is keyof typeof trickTime {
  return Object.hasOwn(trickTime, move);
}
export const gestures = [
  "wave",
  "happy",
  "dance",
  "shy",
  "look",
  "rest",
  "walk",
  "thinking",
  "talking",
] as const;

function pose(x: number, y: number, angle = 0, sx = 1, sy = 1) {
  return `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${sx},${sy})`;
}

export function strokeMoves(move: string, letter: string, variant: number) {
  const spelling = move === "letter" || (move === "juggle" && !!letter);
  const strokes = spelling ? letterStrokes(letter) : [];
  const lean = [-1, 1, -0.55, 0.55][variant % 4];
  const lift = 4 + (Math.floor(variant / 4) % 4) * 2;
  const swing = 12 + (Math.floor(variant / 16) % 3) * 16;
  const phase = ((variant % 12) * Math.PI) / 6;
  return cuts.map(({ id, home: [x, y, angle], length }, i) => {
    const base = pose(x, y, angle);
    const left = i % 2 === 0 ? 1 : -1;
    const frame = (dx: number, dy: number, tilt: number) =>
      pose(x + dx, y + dy, angle + (i < 3 ? Math.max(-6, Math.min(6, tilt)) : tilt));
    const home = pose(100 + (x - 99) * 0.65, 112 + (y - 101) * 0.65, angle, 0.65, 0.65);
    if (move === "juggle" && !letter) {
      const turn = phase + (Math.PI * 2 * i) / cuts.length;
      const radius = 54 + (variant % 4) * 3;
      const orbit = (t: number) =>
        pose(100 + Math.cos(t) * radius, 111 + Math.sin(t) * radius, (t * 180) / Math.PI, 0.59, 0.59);
      const fan = (sign: number) =>
        pose(100 + (i - 3) * 23, 108 + (i - 3) ** 2 * 3, sign * (i - 3) * 16, 0.65, 0.63);
      const cross = (sign: number) => pose(100 + left * sign * 57, 46 + i * 22, left * sign * 78, 0.6, 0.58);
      switch (Math.floor(variant / 4) % 3) {
        case 0:
          return [home, ...[0, 1, 2, 3, 4, 5, 6].map((n) => orbit(turn + (n * Math.PI) / 3)), home];
        case 1:
          return [home, cross(-1), orbit(turn), cross(1), orbit(turn + Math.PI), cross(-1), home];
        default:
          return [home, orbit(turn), fan(1), fan(-1), orbit(turn + Math.PI), home];
      }
    }
    if (move === "arrive") {
      const grab = i < 3 ? pose(x - 22, y + 22, 9) : pose(150 - i * 8, y + left * 29, left * 65);
      return [home, home, grab, base, base, i === 5 ? frame(5, -23, 64) : frame(0, -5, 0), base];
    }
    if (spelling) {
      function reveal(stroke: string) {
        if (move !== "juggle") return [base, stroke, stroke, base];
        // The tux throws all seven cuts, holds the clue, then catches the robot.
        const turn = phase + (2 * Math.PI * i) / cuts.length;
        const arc = (t: number) =>
          pose(100 + 61 * Math.cos(t), 109 + 52 * Math.sin(t), left * 145, 0.53, 0.53);
        return [home, arc(turn), stroke, stroke, stroke, arc(turn + Math.PI), home];
      }
      const s = strokes[i];
      if (!s) return reveal(pose(100, 112, 0, 0, 0));
      const [x1, y1, x2, y2] = s;
      const tilt = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
      const scale = (Math.hypot(x2 - x1, y2 - y1) * 158 + 7) / length;
      const stroke =
        i === 2
          ? pose(21 + 79 * (x1 + x2), 31 + 79 * (y1 + y2), tilt, scale, 0.24)
          : pose(21 + 79 * (x1 + x2), 31 + 79 * (y1 + y2), tilt - 90, 0.76, scale);
      return reveal(stroke);
    }
    const legs = i === 3 || i === 4;
    const arms = i > 4;
    const side = left * lean;
    if (move === "dance") {
      if (i === 5) {
        const a = phase + variant * 0.37;
        const radius = 12 + (variant % 5) * 3;
        return [
          base,
          frame(Math.cos(a) * radius, Math.sin(a) * radius - 8, Math.sin(a) * 24),
          frame(Math.cos(a + 1.4) * radius, Math.sin(a + 1.4) * radius - 8, Math.sin(a + 1.4) * 24),
          frame(Math.cos(a + 2.8) * radius, Math.sin(a + 2.8) * radius - 8, Math.sin(a + 2.8) * 24),
          base,
        ];
      }
      const pulse = Math.sin(phase + i * 0.9) * (5 + (variant % 4) * 2);
      return [
        base,
        frame(side * 4, -lift - pulse, side * (18 + swing)),
        frame(-side * 5, pulse, -side * (24 + swing)),
        frame(side * 3, -lift + pulse, side * 14),
        base,
      ];
    }
    if (move === "happy") {
      const hop = 5 + (variant % 5) * 2;
      return [
        base,
        frame(side * 3, -hop, side * (14 + swing)),
        frame(-side * 3, -hop * 0.35, -side * 10),
        frame(side * 2, -hop * 0.7, side * 18),
        base,
      ];
    }
    if (move === "walk") {
      const stride = 5 + (variant % 4) * 2;
      return [
        base,
        legs ? frame(-side * stride, -lift, side * 30) : frame(0, side * 3, side * 5),
        legs ? frame(side * stride, 0, -side * 24) : frame(0, -side * 3, -side * 5),
        legs ? frame(-side * stride * 0.4, -lift * 0.3, side * 12) : frame(0, side, side * 2),
        base,
      ];
    }
    if (move === "rest") {
      const droop = 2 + (variant % 4);
      return [base, frame(0, droop, side * 2), frame(0, droop + 2, -side), frame(0, droop, side), base];
    }
    if (move === "shy") {
      const tuck = 3 + (variant % 5);
      return [
        base,
        frame(-left * tuck, 3, -left * (8 + swing)),
        frame(left * tuck, 4, left * 5),
        frame(-left * tuck * 0.6, 2, -left * 6),
        base,
      ];
    }
    if (move === "thinking") {
      const look = 3 + (variant % 6);
      return [base, frame(0, -look, -4), frame(left * 2, -look * 1.7, 5), frame(-left, -look, 2), base];
    }
    const beat = (sign: number) => {
      const d = side * sign;
      if (move === "talking") {
        if (id === "bar") return frame(0, sign * lift * 0.55, d * 3);
        if (arms) return frame(-left * 4, -lift * (d > 0 ? 1.8 : 0.3), d * swing);
      }
      if (arms) {
        if (move === "wave" && i === 5) return frame(9, -24, 55 + sign * swing);
        return frame(-left * 4, -lift * 0.5, swing * d);
      }
      if (legs) return frame(0, 0, d * 5);
      if (id === "bar") return frame(0, d * 2, d * 6);
      return frame(0, d * 2, d * 3);
    };
    return [base, beat(1), beat(-1), beat(1), base];
  });
}

// Only the robot paths supply ink. Keep the package joints for gaze, blink and chat.
export function splitLogo(svg: SVGSVGElement, prefix: string) {
  const make = (tag: string) => document.createElementNS("http://www.w3.org/2000/svg", tag);
  const defs = make("defs");
  const headPath = svg.querySelector<SVGPathElement>('[data-part="robot-head"]');
  const bodyPath = svg.querySelector<SVGPathElement>('[data-part="robot-body"]');
  const head = svg.querySelector<SVGGElement>('[data-bone="head"]');
  const body = svg.querySelector<SVGGElement>('[data-bone="body"]');
  const eyes = svg.querySelector<SVGGElement>('[data-bone="eyes"]');
  if (!headPath || !bodyPath || !head || !body || !eyes) return null;
  svg.prepend(defs);
  for (const [part, path] of [
    ["head", headPath],
    ["body", bodyPath],
  ] as const) {
    const copy = path.cloneNode(false) as SVGPathElement;
    copy.id = prefix + part;
    copy.setAttribute("fill", "inherit");
    defs.append(copy);
    path.remove();
  }
  const pieces = cuts.map(({ id, pivot, clip, home }, i) => {
    const joint = make("g");
    const part = make("g");
    const mask = make("clipPath");
    const polygon = make("polygon");
    const ink = make("use");
    polygon.setAttribute("points", clip);
    mask.id = prefix + id;
    mask.append(polygon);
    defs.append(mask);
    ink.setAttribute("href", "#" + prefix + (i < 3 ? "head" : "body"));
    ink.setAttribute("fill", i < 3 ? "currentColor" : bodyPath.getAttribute("fill") || "var(--brand)");
    ink.setAttribute("clip-path", `url(#${mask.id})`);
    ink.setAttribute("transform", `translate(${-pivot[0]} ${-pivot[1]})`);
    const parent = i < 3 ? head : body;
    joint.setAttribute("transform", i < 3 ? "translate(-69 -132)" : "translate(-25 -71)");
    joint.setAttribute("data-part", id);
    joint.setAttribute("data-zone", i < 3 ? "head" : i < 5 ? "feet" : "hands");
    part.style.transform = pose(home[0], home[1], home[2]);
    part.append(ink);
    joint.append(part);
    parent.prepend(joint);
    return part;
  });
  eyes.setAttribute("data-zone", "head");
  return { pieces, eyes };
}
