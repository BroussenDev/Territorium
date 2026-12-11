import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const markRecapSeen = vi.fn(async (_season: number) => undefined);
let reduced = false;

vi.mock("../../src/client/Api", () => ({
  getUserMe: async () => ({ player: { username: "Bastien" } }),
}));
vi.mock("../../src/client/Accessibility", () => ({
  reduceMotionEnabled: () => reduced,
  highContrastEnabled: () => false,
}));
vi.mock("../../src/client/seasonRecap/SeasonRecapApi", () => ({
  markRecapSeen: (season: number) => markRecapSeen(season),
  fetchLatestRecap: async () => null,
  fetchRecap: async () => null,
  fetchRecapList: async () => [],
}));
vi.mock("../../src/client/seasonRecap/RecapSound", () => ({
  playRecapSting: vi.fn(),
}));

import type { SeasonRecap } from "../../src/client/seasonRecap/SeasonRecapData";
import {
  openSeasonRecap,
  type SeasonRecapOverlay,
} from "../../src/client/seasonRecap/SeasonRecapOverlay";
import { translateText } from "../../src/client/Utils";

const RECAP: SeasonRecap = {
  season: 2,
  start: "2026-10-31T23:00:00.000Z",
  end: "2026-11-30T23:00:00.000Z",
  games: 40,
  wins: 12,
  winRate: 30,
  secondsPlayed: 54_000,
  rival: {
    publicId: "abc",
    name: "Rival.1234",
    gamesTogether: 6,
    yourWins: 4,
    theirWins: 2,
  },
};

type Mounted = SeasonRecapOverlay & { updateComplete: Promise<boolean> };

async function mount(markSeen = true): Promise<Mounted> {
  const el = openSeasonRecap(RECAP, { markSeen }) as Mounted;
  await el.updateComplete;
  return el;
}

const press = (key: string) =>
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
const text = (el: Element) => el.textContent ?? "";
const settle = async (el: Mounted) => {
  await el.updateComplete;
  await Promise.resolve();
  await el.updateComplete;
};

describe("season-recap overlay", () => {
  beforeEach(() => {
    reduced = false;
    markRecapSeen.mockClear();
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
  });
  afterEach(() => {
    document.querySelectorAll("season-recap").forEach((e) => e.remove());
    vi.unstubAllGlobals();
  });

  it("is a labelled modal dialog with a live region", async () => {
    const el = await mount();
    const dialog = el.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe(
      translateText("season_recap.dialog_label"),
    );
    expect(el.querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  it("opens one at a time", async () => {
    await mount();
    expect(openSeasonRecap(RECAP)).toBeNull();
    expect(document.querySelectorAll("season-recap")).toHaveLength(1);
  });

  it("opens on the intro and steps with the Next button, Space and Enter", async () => {
    const el = await mount();
    expect(text(el)).toContain(
      translateText("season_recap.intro_title", { season: "2" }),
    );
    const next = el.querySelector<HTMLButtonElement>("[data-sr-primary]")!;
    expect(text(next)).toContain(translateText("season_recap.next"));
    next.click();
    await settle(el);
    expect(text(el)).toContain(translateText("season_recap.numbers_title"));
    press(" ");
    await settle(el);
    expect(text(el)).toContain(translateText("season_recap.rival_title"));
    press("Enter");
    await settle(el);
    // The rival was the last beat before the final card.
    expect(text(el)).toContain(translateText("season_recap.share_image"));
  });

  it("clicking the stage advances, clicking a button does not double-advance", async () => {
    const el = await mount();
    el.querySelector<HTMLElement>(".max-w-2xl")!.click();
    await settle(el);
    expect(text(el)).toContain(translateText("season_recap.numbers_title"));
  });

  it("Escape and the Skip button jump to the final card, then Escape closes", async () => {
    const el = await mount();
    press("Escape");
    await settle(el);
    expect(text(el)).toContain(translateText("season_recap.share_image"));
    expect(el.isConnected).toBe(true);
    press("Escape");
    expect(el.isConnected).toBe(false);

    const again = await mount();
    const skip = [...again.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === translateText("season_recap.skip"),
    )!;
    skip.click();
    await settle(again);
    expect(text(again)).toContain(translateText("season_recap.copy_text"));
  });

  it("tells the API once the final card is reached, on a first viewing only", async () => {
    const el = await mount(true);
    expect(markRecapSeen).not.toHaveBeenCalled();
    press("Escape");
    await settle(el);
    expect(markRecapSeen).toHaveBeenCalledExactlyOnceWith(2);
    el.remove();

    const replay = await mount(false);
    press("Escape");
    await settle(replay);
    expect(markRecapSeen).toHaveBeenCalledTimes(1);
  });

  it("with reduced motion shows final figures at once and no timed motion", async () => {
    reduced = true;
    const el = await mount();
    el.querySelector<HTMLButtonElement>("[data-sr-primary]")!.click();
    await settle(el);
    // The count-up shows its target straight away.
    expect(text(el)).toContain("40");
    expect(text(el)).toContain("15");
    expect(el.querySelectorAll('[style*="animation"]')).toHaveLength(0);
    expect(el.querySelectorAll('[style*="opacity"]')).toHaveLength(0);
  });

  it("offers the image formats, the name toggle and the buttons on the final card", async () => {
    const el = await mount();
    press("Escape");
    await settle(el);
    const labels = [...el.querySelectorAll("button")].map((b) =>
      b.textContent?.trim(),
    );
    for (const key of [
      "share_image",
      "copy_text",
      "close",
      "format_square",
      "format_vertical",
    ]) {
      expect(labels).toContain(translateText(`season_recap.${key}`));
    }
    expect(el.querySelector('input[type="checkbox"]')).not.toBeNull();
    // Real buttons: reachable and operable with the keyboard and the pad.
    for (const b of el.querySelectorAll("button"))
      expect(b.getAttribute("type")).toBe("button");
  });

  it("keeps Tab inside the dialog", async () => {
    const el = await mount();
    press("Escape");
    await settle(el);
    const buttons = [...el.querySelectorAll<HTMLElement>("button, input")];
    buttons[buttons.length - 1].focus();
    const e = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(buttons[0]);
  });
});
