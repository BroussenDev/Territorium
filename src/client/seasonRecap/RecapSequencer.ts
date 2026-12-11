import type { SeasonRecap } from "./SeasonRecapData";

// The beat sequencer of the "Your season" screen, as a pure state machine:
// which beats a recap has, how long each lasts, and how a click, a skip or
// the passing of time moves from one to the next. The screen only renders
// what this says.

export type BeatId =
  | "intro"
  | "numbers"
  | "rank"
  | "bestWin"
  | "favourites"
  | "rival"
  | "clan"
  | "final";

/** How long each beat plays on its own before the next one, in ms. */
export const BEAT_MS: Record<BeatId, number> = {
  intro: 3500,
  numbers: 6000,
  rank: 5500,
  bestWin: 4500,
  favourites: 4500,
  rival: 4500,
  clan: 3500,
  final: 0,
};

/** The beats this recap has something to show for, in playing order. */
export function beatsFor(recap: SeasonRecap): BeatId[] {
  const beats: BeatId[] = ["intro", "numbers"];
  if (recap.ranked) beats.push("rank");
  if (recap.bestWin) beats.push("bestWin");
  if (recap.favouriteMap || recap.favouriteMode || recap.favouriteCountry) {
    beats.push("favourites");
  }
  if (recap.rival) beats.push("rival");
  if (recap.clan) beats.push("clan");
  beats.push("final");
  return beats;
}

/** Playing time of the beats, the final card excluded. */
export function totalMs(beats: readonly BeatId[]): number {
  return beats.reduce((sum, b) => sum + BEAT_MS[b], 0);
}

export interface SequenceState {
  readonly beats: readonly BeatId[];
  readonly index: number;
  /** Time spent on the current beat. */
  readonly elapsedMs: number;
  /** No timed motion: beats do not advance on their own. */
  readonly reducedMotion: boolean;
}

export function createSequence(
  beats: readonly BeatId[],
  reducedMotion: boolean,
): SequenceState {
  return { beats, index: 0, elapsedMs: 0, reducedMotion };
}

export const currentBeat = (s: SequenceState): BeatId =>
  s.beats[Math.min(s.index, s.beats.length - 1)] ?? "final";

export const isFinal = (s: SequenceState): boolean =>
  s.index >= s.beats.length - 1;

/** The next beat; the final card stays where it is. */
export function advance(s: SequenceState): SequenceState {
  if (isFinal(s)) return s;
  return { ...s, index: s.index + 1, elapsedMs: 0 };
}

/** Straight to the final card. */
export function skip(s: SequenceState): SequenceState {
  if (isFinal(s)) return s;
  return { ...s, index: s.beats.length - 1, elapsedMs: 0 };
}

/**
 * Time passes. A beat that has played its full length gives way to the next
 * one, except with reduced motion, where the player steps through at their
 * own pace.
 */
export function tick(s: SequenceState, dtMs: number): SequenceState {
  if (isFinal(s) || dtMs <= 0) return s;
  const elapsedMs = s.elapsedMs + dtMs;
  if (!s.reducedMotion && elapsedMs >= BEAT_MS[currentBeat(s)]) {
    return advance(s);
  }
  return { ...s, elapsedMs };
}

/** How far through the current beat, 0 to 1 (1 for the final card). */
export function beatProgress(s: SequenceState): number {
  const length = BEAT_MS[currentBeat(s)];
  if (length <= 0) return 1;
  return Math.min(1, s.elapsedMs / length);
}

// ------------------------------------------------------------- counting up

export const easeOutCubic = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
};

export interface CountUpOptions {
  delayMs?: number;
  durationMs?: number;
  /** Value shown before the count starts. */
  from?: number;
  /** Decimals kept (0 = whole numbers). */
  decimals?: number;
  reducedMotion?: boolean;
}

/**
 * The number shown `elapsedMs` into a beat for a figure counting up to
 * `target`: eased, never past the target, and the target at once with
 * reduced motion.
 */
export function countUp(
  target: number,
  elapsedMs: number,
  options: CountUpOptions = {},
): number {
  const {
    delayMs = 0,
    durationMs = 1500,
    from = 0,
    decimals = 0,
    reducedMotion = false,
  } = options;
  if (reducedMotion || durationMs <= 0) return target;
  const t = (elapsedMs - delayMs) / durationMs;
  if (t <= 0) return from;
  if (t >= 1) return target;
  const scale = Math.pow(10, decimals);
  const value = from + (target - from) * easeOutCubic(t);
  return Math.round(value * scale) / scale;
}

/** Whether a figure that starts at `delayMs` is already on screen. */
export const startedBy = (
  elapsedMs: number,
  delayMs: number,
  reducedMotion: boolean,
): boolean => reducedMotion || elapsedMs >= delayMs;
