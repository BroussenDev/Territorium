import { fetchLatestRecap } from "./SeasonRecapApi";
import type { SeasonRecap } from "./SeasonRecapData";

// When the "Your season" screen shows: once per page load, on arrival at the
// home menu, never during a match, and only after the other popups (What's
// new, support and bug replies, the boot prompts) are gone and stayed gone
// for a moment.

/** The menu must be free of other popups for this long before the recap. */
export const QUIET_MS = 2500;
/** How often the menu is looked at while waiting. */
export const POLL_MS = 500;
/** Give up waiting for the menu to be free after this long. */
export const MAX_WAIT_MS = 15 * 60 * 1000;

/** Popups the recap waits for, besides any open modal dialog. */
export const POPUP_SELECTOR = [
  "whats-new",
  "support-replies",
  "bug-replies",
  "dev-notice",
  '[role="dialog"]',
  '[aria-modal="true"]',
  "dialog[open]",
  "o-modal[open]",
].join(", ");

export function defaultIsInGame(): boolean {
  return document.body.classList.contains("in-game");
}

export function defaultPopupOpen(): boolean {
  if (document.querySelector("season-recap") !== null) return true;
  return [...document.querySelectorAll(POPUP_SELECTOR)].some(
    (el) => el.closest("season-recap") === null,
  );
}

export interface RecapTriggerDeps {
  fetchLatest: () => Promise<SeasonRecap | null>;
  isInGame: () => boolean;
  popupOpen: () => boolean;
  /** Shows the screen (which tells the API once it was watched). */
  play: (recap: SeasonRecap) => void;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

let startedThisPage = false;

/**
 * Looks for a recap and plays it when the menu is free. Returns true when the
 * screen was shown. Silent about every failure.
 */
export async function runRecapTrigger(
  deps: RecapTriggerDeps,
  opts: { quietMs?: number; pollMs?: number; maxWaitMs?: number } = {},
): Promise<boolean> {
  if (startedThisPage) return false;
  startedThisPage = true;
  const quietMs = opts.quietMs ?? QUIET_MS;
  const pollMs = opts.pollMs ?? POLL_MS;
  const maxWaitMs = opts.maxWaitMs ?? MAX_WAIT_MS;
  try {
    // Never during a match: the menu is not where the player is.
    if (deps.isInGame()) {
      startedThisPage = false;
      return false;
    }
    const recap = await deps.fetchLatest();
    if (recap === null || recap.seen === true) return false;
    const startedAt = deps.now();
    let freeSince: number | null = null;
    while (deps.now() - startedAt < maxWaitMs) {
      const free = !deps.isInGame() && !deps.popupOpen();
      const t = deps.now();
      if (!free) freeSince = null;
      else if (freeSince === null) freeSince = t;
      else if (t - freeSince >= quietMs) {
        deps.play(recap);
        return true;
      }
      await deps.sleep(pollMs);
    }
    return false;
  } catch {
    return false;
  }
}

/** Test hook: lets the trigger run again in the same page. */
export function resetRecapTriggerForTests(): void {
  startedThisPage = false;
}

/** The real thing, called from the menu once everything else had its turn. */
export async function showSeasonRecapIfAny(): Promise<boolean> {
  return runRecapTrigger({
    fetchLatest: fetchLatestRecap,
    isInGame: defaultIsInGame,
    popupOpen: defaultPopupOpen,
    play: (recap) => {
      void import("./SeasonRecapOverlay").then((m) =>
        m.openSeasonRecap(recap, { markSeen: true }),
      );
    },
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
}
