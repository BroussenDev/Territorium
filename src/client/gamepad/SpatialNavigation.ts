/**
 * Spatial navigation scoring: given the focused rectangle and a list of
 * candidate rectangles, pick the best neighbor in a direction. Pure.
 */

export interface NavRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type NavDir = "up" | "down" | "left" | "right";

/** Cross-axis misalignment costs this many times more than distance. */
const CROSS_WEIGHT = 2;

/**
 * Lower is better; Infinity when `to` is not in direction `dir` of `from`.
 * A candidate must lie further along the axis than `from` (by centers), so
 * moving never loops back onto the same element or an overlapping one.
 */
export function scoreCandidate(
  from: NavRect,
  to: NavRect,
  dir: NavDir,
): number {
  const fcx = (from.left + from.right) / 2;
  const fcy = (from.top + from.bottom) / 2;
  const tcx = (to.left + to.right) / 2;
  const tcy = (to.top + to.bottom) / 2;

  let along: number; // center distance along the movement axis
  let gap: number; // edge gap along the axis (>= 0)
  let cross: number; // center misalignment on the other axis
  let overlap: boolean; // ranges overlap on the cross axis

  switch (dir) {
    case "right":
      along = tcx - fcx;
      gap = Math.max(0, to.left - from.right);
      cross = Math.abs(tcy - fcy);
      overlap = to.top < from.bottom && to.bottom > from.top;
      break;
    case "left":
      along = fcx - tcx;
      gap = Math.max(0, from.left - to.right);
      cross = Math.abs(tcy - fcy);
      overlap = to.top < from.bottom && to.bottom > from.top;
      break;
    case "down":
      along = tcy - fcy;
      gap = Math.max(0, to.top - from.bottom);
      cross = Math.abs(tcx - fcx);
      overlap = to.left < from.right && to.right > from.left;
      break;
    case "up":
      along = fcy - tcy;
      gap = Math.max(0, from.top - to.bottom);
      cross = Math.abs(tcx - fcx);
      overlap = to.left < from.right && to.right > from.left;
      break;
  }

  if (!(along > 0.5)) return Infinity;
  // Elements that line up with the origin are favored: their misalignment is
  // halved, so a tall list item beats a nearer but offset one.
  const crossCost = overlap ? cross * 0.5 : cross;
  return gap + along * 0.25 + crossCost * CROSS_WEIGHT;
}

/** Index of the best candidate in `dir`, or -1. `skip` is never returned. */
export function pickNext(
  from: NavRect,
  candidates: ArrayLike<NavRect>,
  dir: NavDir,
  skip: number = -1,
): number {
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    if (i === skip) continue;
    const s = scoreCandidate(from, candidates[i], dir);
    if (s < bestScore) {
      bestScore = s;
      best = i;
    }
  }
  return best;
}

/**
 * Starting focus when nothing is focused: the candidate nearest the top-left
 * of the list (reading order), which is where menus start.
 */
export function pickInitial(candidates: ArrayLike<NavRect>): number {
  let best = -1;
  let bestKey = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    // Rows of ~40px read left to right.
    const key = Math.round(c.top / 40) * 100000 + c.left;
    if (key < bestKey) {
      bestKey = key;
      best = i;
    }
  }
  return best;
}
