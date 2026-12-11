import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  apiMockFactory,
  authMockFactory,
  flushAsync,
  utilsMockFactory,
} from "./ClanModalTestUtils";

vi.mock("../../../src/client/Api", () => apiMockFactory());
vi.mock("../../../src/client/Auth", () => authMockFactory());
vi.mock("../../../src/client/Utils", () => utilsMockFactory());
vi.mock("../../../src/client/ClanApi", () => ({
  fetchClanWeekly: vi.fn(),
  ackClanWeekly: vi.fn(async () => undefined),
  buyClanSealItem: vi.fn(),
}));

import type { ClanInfo, ClanWeekly } from "../../../src/client/ClanApi";
import {
  ackClanWeekly,
  buyClanSealItem,
  fetchClanWeekly,
} from "../../../src/client/ClanApi";
import {
  announceWeeklyCompletion,
  ClanWeeklyView,
  formatTimeLeft,
} from "../../../src/client/components/clan/ClanWeeklyView";
import { showToast } from "../../../src/client/Utils";

const clan: ClanInfo = {
  name: "Test Clan",
  tag: "TST",
  description: "",
  isOpen: true,
  memberCount: 5,
};

function weekly(overrides: Partial<ClanWeekly> = {}): ClanWeekly {
  return {
    status: "inProgress",
    week: "W2026-12-14",
    startsAt: "2026-12-13T23:00:00.000Z",
    endsAt: "2099-12-20T23:00:00.000Z",
    challenge: { id: "nations_wins" },
    target: 20,
    progress: 5,
    myContribution: 3,
    myLimit: 8,
    memberCount: 5,
    minMembers: 3,
    topContributors: [
      { publicId: "p1", username: "alice", amount: 4, isMe: false },
      { publicId: "p2", username: "bob", amount: 3, isMe: true },
    ],
    streak: 2,
    history: [
      {
        week: "W2026-12-07",
        challengeId: "team_wins",
        target: 12,
        progress: 12,
        completed: true,
        streak: 2,
      },
    ],
    seals: 25,
    treasury: 700,
    reward: { seals: 30 },
    award: null,
    notify: null,
    canSpend: true,
    shelf: [
      { item: "color:bronze", price: 20, currency: "seals", owned: false },
      { item: "symbol:gem", price: 30, currency: "seals", owned: false },
      { item: "frame:gilded", price: 600, currency: "hard", owned: false },
    ],
    ...overrides,
  };
}

const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>;

async function mount(role: "leader" | "member" | null = "leader") {
  if (!customElements.get("clan-weekly-view")) {
    customElements.define("clan-weekly-view", ClanWeeklyView);
  }
  const el = document.createElement("clan-weekly-view") as ClanWeeklyView;
  el.clan = clan;
  el.myRole = role;
  document.body.appendChild(el);
  await flushAsync(el);
  await flushAsync(el);
  return el;
}

beforeEach(() => {
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("ClanWeeklyView states", () => {
  it("shows a spinner while loading", async () => {
    mocked(fetchClanWeekly).mockImplementation(() => new Promise(() => {}));
    const el = await mount();
    expect(el.querySelector("[data-weekly-view]")).toBeNull();
    expect(el.querySelector("[data-weekly-state]")).toBeNull();
  });

  it("explains when the player has no clan", async () => {
    const el = await mount(null);
    expect(el.textContent).toContain("clan_weekly.no_clan");
    expect(fetchClanWeekly).not.toHaveBeenCalled();
  });

  it("explains when the challenge cannot be loaded", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(false);
    const el = await mount();
    expect(el.textContent).toContain("clan_weekly.unavailable");
  });

  it("asks for more members when the clan is too small", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(
      weekly({ status: "tooFew", memberCount: 2 }),
    );
    const el = await mount();
    expect(
      el.querySelector("[data-weekly-view]")?.getAttribute("data-weekly-view"),
    ).toBe("tooFew");
    expect(el.textContent).toContain("clan_weekly.too_few");
    expect(el.querySelector("[data-weekly-progress]")).toBeNull();
  });

  it("says so when staff paused the feature", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(weekly({ status: "paused" }));
    const el = await mount();
    expect(el.textContent).toContain("clan_weekly.paused");
  });

  it("shows the progress, my part, the top contributors and the streak", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(weekly());
    const el = await mount();
    expect(el.querySelector("[data-weekly-title]")?.textContent).toContain(
      "clan_weekly.challenge_nations_wins_title",
    );
    const bar = el.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute("aria-valuenow")).toBe("5");
    expect(bar.getAttribute("aria-valuemax")).toBe("20");
    expect(el.querySelector("[data-weekly-mine]")).not.toBeNull();
    expect(el.textContent).toContain("alice");
    expect(el.querySelector("[data-weekly-streak]")).not.toBeNull();
    expect(el.querySelector("clan-weekly-badge")).not.toBeNull();
    expect(el.querySelectorAll("[data-shelf-item]").length).toBe(3);
  });

  it("shows the completed state with its reward", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(
      weekly({
        status: "completed",
        progress: 20,
        award: { week: "W2026-12-14", streak: 3, seals: 30 },
      }),
    );
    const el = await mount();
    expect(
      el.querySelector("[data-weekly-view]")?.getAttribute("data-weekly-view"),
    ).toBe("completed");
    expect(el.textContent).toContain("clan_weekly.completed_title");
  });

  it("lets only the leader and officers spend seals", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(weekly({ canSpend: false }));
    const el = await mount("member");
    expect(el.textContent).toContain("clan_weekly.shelf_officers");
    expect(
      Array.from(el.querySelectorAll("[data-shelf-item] button")).length,
    ).toBe(0);
  });

  it("disables a purchase the clan cannot afford", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(
      weekly({ seals: 10, treasury: 0 }),
    );
    const el = await mount();
    const buttons = Array.from(
      el.querySelectorAll<HTMLButtonElement>("[data-shelf-item] button"),
    );
    expect(buttons.length).toBe(3);
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });

  it("prices treasury items in emeralds against the treasury", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(
      weekly({ seals: 500, treasury: 100 }),
    );
    const el = await mount();
    const frame = el.querySelector<HTMLButtonElement>(
      '[data-shelf-item="frame:gilded"] button',
    )!;
    expect(frame.disabled).toBe(true);
    expect(frame.textContent).toContain("shelf_buy_hard");
    const seal = el.querySelector<HTMLButtonElement>(
      '[data-shelf-item="color:bronze"] button',
    )!;
    expect(seal.disabled).toBe(false);
  });

  it("buys an item after confirming and announces the fresh balance", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(weekly());
    mocked(buyClanSealItem).mockResolvedValue(
      weekly({
        seals: 5,
        shelf: [
          { item: "color:bronze", price: 20, currency: "seals", owned: true },
          { item: "symbol:gem", price: 30, currency: "seals", owned: false },
        ],
      }),
    );
    const el = await mount();
    const events: CustomEvent[] = [];
    el.addEventListener("clan-seals-changed", (e) =>
      events.push(e as CustomEvent),
    );
    el.querySelector<HTMLButtonElement>(
      '[data-shelf-item="color:bronze"] button',
    )!.click();
    await flushAsync(el);
    const dialog = el.querySelector("confirm-dialog")!;
    dialog.dispatchEvent(new CustomEvent("confirm"));
    await flushAsync(el);
    expect(buyClanSealItem).toHaveBeenCalledWith("TST", "color:bronze");
    expect(events[0].detail).toEqual({
      sealBalance: "5",
      crestUnlocks: ["color:bronze"],
      hardBalance: "700",
    });
  });
});

describe("completion toast", () => {
  it("is shown once and acknowledged", async () => {
    const notify = { week: "W2026-12-14", streak: 1, seals: 20 };
    mocked(fetchClanWeekly).mockResolvedValue(weekly({ notify }));
    await announceWeeklyCompletion("ONCE");
    await announceWeeklyCompletion("ONCE");
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(ackClanWeekly).toHaveBeenCalledTimes(1);
    expect(ackClanWeekly).toHaveBeenCalledWith("ONCE", "W2026-12-14");
  });

  it("is not shown when the member already saw it", async () => {
    mocked(fetchClanWeekly).mockResolvedValue(weekly({ notify: null }));
    await announceWeeklyCompletion("SEEN");
    expect(showToast).not.toHaveBeenCalled();
  });

  it("is shown when the tab opens on a completed week", async () => {
    const notify = { week: "W2026-12-21", streak: 1, seals: 20 };
    mocked(fetchClanWeekly).mockResolvedValue(
      weekly({ status: "completed", notify }),
    );
    await mount();
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});

describe("formatTimeLeft", () => {
  it("picks the coarsest useful unit", () => {
    expect(formatTimeLeft(2 * 86_400_000 + 3_600_000)).toBe(
      "clan_weekly.time_days",
    );
    expect(formatTimeLeft(2 * 3_600_000)).toBe("clan_weekly.time_hours");
    expect(formatTimeLeft(5 * 60_000)).toBe("clan_weekly.time_minutes");
  });
});
