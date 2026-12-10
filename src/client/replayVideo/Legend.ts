import { SNAPSHOT_OTHER_OWNER_INDEX } from "./TerritorySnapshots";

/**
 * The end-of-game video legend: who owns how much of the land at a given
 * frame. Pure functions, so the ranking is testable without a canvas.
 */

/** Rows shown for the top of the ranking. */
export const LEGEND_TOP_COUNT = 5;
/** Two players closer than this share of the land keep their previous order. */
export const LEGEND_TIE_SHARE = 0.002;
/** Longest name kept, in characters. */
export const LEGEND_MAX_NAME_CHARS = 24;

export interface LegendEntry {
  /** Palette index of the player. */
  index: number;
  name: string;
  /** Fraction of the land owned, in [0, 1]. */
  share: number;
  /** 1-based rank among all named owners. */
  rank: number;
  isOwn: boolean;
}

export interface LegendInput {
  /** Cells owned per palette index, for the frame before the current time. */
  from: ArrayLike<number>;
  /** Cells owned per palette index for the next snapshot (same as from if none). */
  to: ArrayLike<number>;
  /** Weight of `to` in [0, 1]. */
  mix: number;
  /** Display name per palette index ("" or missing = not shown). */
  names: readonly string[];
  /** Land cells of the map (share denominator). */
  landCells: number;
  /** Palette index of the viewing player, 0 when unknown. */
  ownIndex: number;
}

/** Counts owned cells per palette index from one snapshot's owners array. */
export function countOwners(owners: Uint8Array): Uint32Array {
  const counts = new Uint32Array(SNAPSHOT_OTHER_OWNER_INDEX + 1);
  for (let i = 0; i < owners.length; i++) counts[owners[i]]++;
  return counts;
}

/** Number of land cells in a terrain grid (bit 7 of the terrain byte). */
export function countLand(terrain: Uint8Array): number {
  let land = 0;
  for (let i = 0; i < terrain.length; i++)
    if ((terrain[i] & 0x80) !== 0) land++;
  return land;
}

/** Shortens a name to `max` characters, with an ellipsis. */
export function clipName(name: string, max = LEGEND_MAX_NAME_CHARS): string {
  const chars = Array.from(name.trim());
  if (chars.length <= max) return chars.join("");
  return chars.slice(0, max - 1).join("") + "…";
}

/** Share as text: "12%" and one decimal under 10% ("4.5%"), "<0.1%" when tiny. */
export function formatShare(share: number): string {
  const pct = share * 100;
  if (pct <= 0) return "0%";
  if (pct < 0.1) return "<0.1%";
  if (pct < 10) return `${(Math.round(pct * 10) / 10).toString()}%`;
  return `${Math.round(pct)}%`;
}

/**
 * Ranks the named owners at a fractional position between two snapshots.
 * `previous` is the order of the last frame (palette indices): players whose
 * shares differ by less than LEGEND_TIE_SHARE keep their relative order, so
 * ties and near-ties never flicker. Returns every named owner, best first.
 */
export function rankLegend(
  input: LegendInput,
  previous: readonly number[] = [],
): LegendEntry[] {
  const { from, to, mix, names, landCells, ownIndex } = input;
  const cells = new Map<number, number>();
  let owned = 0;
  for (let i = 1; i < SNAPSHOT_OTHER_OWNER_INDEX; i++) {
    const a = from[i] ?? 0;
    const b = to[i] ?? 0;
    const value = a + (b - a) * mix;
    owned += value;
    const name = names[i];
    if (name !== undefined && name !== "" && value > 0) cells.set(i, value);
  }
  const denominator = landCells > 0 ? landCells : Math.max(1, owned);
  const eps = LEGEND_TIE_SHARE * denominator;

  // Start from the previous order, new owners appended by index.
  const order: number[] = previous.filter((i) => cells.has(i));
  const seen = new Set(order);
  for (const i of [...cells.keys()].sort((x, y) => x - y)) {
    if (!seen.has(i)) order.push(i);
  }
  // Bubble upwards whoever clearly leads the one above (stable on near-ties).
  for (let pass = 0; pass < order.length; pass++) {
    let swapped = false;
    for (let k = 0; k + 1 < order.length; k++) {
      if ((cells.get(order[k + 1]) ?? 0) > (cells.get(order[k]) ?? 0) + eps) {
        [order[k], order[k + 1]] = [order[k + 1], order[k]];
        swapped = true;
      }
    }
    if (!swapped) break;
  }
  return order.map((index, k) => ({
    index,
    name: names[index],
    share: Math.min(1, (cells.get(index) ?? 0) / denominator),
    rank: k + 1,
    isOwn: index === ownIndex,
  }));
}

/**
 * The rows to draw: the top entries, plus the viewing player's own entry
 * (with their real rank) when they are outside the top.
 */
export function visibleLegend(
  ranked: readonly LegendEntry[],
  top = LEGEND_TOP_COUNT,
): LegendEntry[] {
  const rows = ranked.slice(0, top);
  const own = ranked.find((e) => e.isOwn);
  if (own !== undefined && own.rank > top) rows.push(own);
  return rows;
}
