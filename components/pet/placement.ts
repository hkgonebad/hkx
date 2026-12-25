type Point = { x: number; y: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function petSpot(
  button: HTMLButtonElement,
  side: "left" | "right",
  step: number,
  drop?: Point
): Point & { onArrow?: boolean } {
  const view = window.visualViewport;
  const left = view?.offsetLeft ?? 0;
  const top = view?.offsetTop ?? 0;
  const width = view?.width ?? window.innerWidth;
  const height = view?.height ?? window.innerHeight;
  const current = button.getBoundingClientRect();
  const { width: w, height: h } = current;
  if (!w || !h) return { x: left, y: top };
  const header = document.querySelector(".topBar")?.getBoundingClientRect();
  const minX = left + 10;
  const maxX = Math.max(minX, left + width - w - 10);
  const minY = Math.max(top, header?.bottom ?? 0) + 8;
  const bottom = top + height - h - 14;
  if (bottom < minY) return { x: left + 10, y: Math.max(top, bottom) };
  let x = clamp(drop?.x ?? (side === "right" ? maxX : minX), minX, maxX);
  let arrow: DOMRect | undefined;
  const boxes = [...document.querySelectorAll("[data-pet-obstacle]")].map((node) => {
    const box = node.getBoundingClientRect();
    if (node.getAttribute("data-pet-obstacle") === "scrolltop") arrow = box;
    return box;
  });
  const blocked = (px: number, py: number) =>
    boxes.some((box) => px < box.right && px + w > box.left && py < box.bottom && py + h > box.top);
  const sidebar = document.querySelector("aside")?.getBoundingClientRect();
  const edge = sidebar?.width ? clamp(sidebar.right - w - 8, minX, maxX) : minX;
  // When a drop straddles the sidebar and video, keep the robot at the chosen height.
  if (drop && sidebar && x + w / 2 < sidebar.right && blocked(x, drop.y) && !blocked(edge, drop.y)) {
    x = edge;
  }
  const maxY = boxes.reduce((y, box) => {
    if (box === arrow) return y;
    if (x + w <= box.left || x >= box.right || y < box.top - h || y > box.bottom) return y;
    return Math.max(minY, box.top - h - 8);
  }, bottom);
  const y = clamp(drop?.y ?? maxY - h * [0, 1.1, 0.45, 0.8][step % 4], minY, maxY);
  if (drop && !blocked(x, y)) return { x, y };

  // Probe a few points around each landing. Never read page text or form values.
  let fallback: Point | undefined;
  let lastResort: Point | undefined;
  function clear(px: number, py: number) {
    if (blocked(px, py)) return false;
    lastResort ??= { x: px, y: py };
    let overText = false;
    for (const [dx, dy] of [
      [0.5, 0.5],
      [0.15, 0.15],
      [0.85, 0.15],
      [0.15, 0.85],
      [0.85, 0.85],
    ]) {
      for (const node of document.elementsFromPoint?.(px + w * dx, py + h * dy) ?? []) {
        if (button.contains(node)) continue;
        if (node.matches("a,button,input,textarea,select,iframe,nextjs-portal,[role=button],label"))
          return false;
        if (node.matches("h1,h2,h3,p")) overText = true;
      }
    }
    // On a full page of text, leave the controls free.
    if (overText) fallback ??= { x: px, y: py };
    return !overText;
  }
  // The wrapper stays put while the arrow itself slides in.
  if (
    arrow &&
    side === "right" &&
    !drop &&
    x < arrow.right &&
    x + w > arrow.left &&
    y < arrow.bottom &&
    y + h > arrow.top
  ) {
    const px = clamp(arrow.left + (arrow.width - w) / 2, minX, maxX);
    const py = arrow.top - h;
    if (py >= minY && py <= bottom && clear(px, py)) return { x: px, y: py, onArrow: true };
  }
  const nearLeft = clamp(edge + w + 16, minX, maxX);
  const innerLeft = clamp(left + width * 0.42 - w / 2, minX, maxX);
  const candidates = new Set(
    side === "left" ? [x, edge, nearLeft, minX, innerLeft, maxX] : [x, maxX, edge, minX]
  );
  let alternate: Point | undefined;
  // Check both edges near the feet before looking above the page content.
  for (let row = 0; row <= Math.ceil((y - minY) / (h / 2)); row++) {
    const py = Math.max(minY, y - (row * h) / 2);
    for (const px of candidates) {
      if (!clear(px, py)) continue;
      if (Math.abs(px - x) < width / 2) return { x: px, y: py };
      alternate ??= { x: px, y: py };
    }
    if (alternate && (row >= 3 || py === minY)) return alternate;
  }
  return fallback ?? lastResort ?? { x, y };
}
