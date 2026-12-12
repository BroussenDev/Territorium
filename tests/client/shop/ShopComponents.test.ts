import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResolvedCosmetic } from "../../../src/client/Cosmetics";
import {
  categoryProgress,
  computeProgress,
  DEFAULT_QUERY,
  featuredItems,
  groupObtainedAt,
  isNewlyObtained,
  newlyOwned,
  queryGroups,
  setProgress,
  storeHashFor,
  type ItemGroup,
} from "../../../src/client/components/shop/CollectionModel";
import "../../../src/client/components/shop/CollectionProgress";
import type { CollectionProgress } from "../../../src/client/components/shop/CollectionProgress";
import {
  addOutfit,
  applyOutfit,
  deleteOutfit,
  renameOutfit,
  resolveOutfit,
} from "../../../src/client/components/shop/Outfits";
import "../../../src/client/components/shop/RarityCard";
import type { RarityCard } from "../../../src/client/components/shop/RarityCard";
import "../../../src/client/components/shop/SupportCreatorButton";
import {
  supportCreatorMode,
  type SupportCreatorButton,
} from "../../../src/client/components/shop/SupportCreatorButton";
import "../../../src/client/components/shop/UnlockReveal";
import type { UnlockReveal } from "../../../src/client/components/shop/UnlockReveal";
import type { UserMeResponse } from "../../../src/core/ApiSchemas";
import {
  ACTIVE_LOADOUT_KEY,
  CROWN_KEY,
  EFFECTS_KEY,
  FLAG_KEY,
  LOADOUTS_KEY,
  PATTERN_KEY,
  UserSettings,
} from "../../../src/core/game/UserSettings";

const reduceMotion = vi.hoisted(() => ({ value: false }));
vi.mock("../../../src/client/Accessibility", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../src/client/Accessibility")
  >()),
  reduceMotionEnabled: () => reduceMotion.value,
}));

function item(
  type: ResolvedCosmetic["type"],
  name: string,
  rarity: string,
  relationship: ResolvedCosmetic["relationship"],
  extra: Partial<ResolvedCosmetic> = {},
): ResolvedCosmetic {
  return {
    type,
    cosmetic: { name, rarity, product: null, affiliateCode: null } as never,
    colorPalette: null,
    relationship,
    key: `${type}:${name}`,
    ...extra,
  };
}

const catalogue: ResolvedCosmetic[] = [
  item("skin", "alpha", "common", "owned"),
  item("skin", "beta", "epic", "owned"),
  item("skin", "gamma", "legendary", "purchasable"),
  item("skin", "retired", "rare", "blocked"),
  item("crown", "ring", "rare", "purchasable"),
  {
    type: "pattern",
    cosmetic: null,
    colorPalette: null,
    relationship: "owned",
    key: "pattern:default",
  },
];

const names: Record<string, string> = {
  alpha: "Alpha",
  beta: "Beta",
  gamma: "Gamma",
};
const nameOf = (r: ResolvedCosmetic) =>
  names[r.cosmetic?.name ?? ""] ?? r.cosmetic?.name ?? "";

describe("collection maths", () => {
  it("computes counts, percentages and the empty case", () => {
    expect(computeProgress(3, 4)).toEqual({
      owned: 3,
      total: 4,
      percent: 75,
      complete: false,
    });
    expect(computeProgress(4, 4).complete).toBe(true);
    expect(computeProgress(9, 4).owned).toBe(4);
    expect(computeProgress(0, 0)).toEqual({
      owned: 0,
      total: 0,
      percent: 0,
      complete: false,
    });
    expect(computeProgress(-2, 5).owned).toBe(0);
  });

  it("counts only owned and purchasable catalogue items, not blocked or default", () => {
    const { progress, missing } = categoryProgress(catalogue, "skins");
    expect(progress.owned).toBe(2);
    expect(progress.total).toBe(3);
    expect(missing.map((g) => g[0].key)).toEqual(["skin:gamma"]);
    expect(categoryProgress([], "flags").progress.total).toBe(0);
  });

  it("tracks partly owned sets from the player's flares", () => {
    const pieces = [
      item("skin", "alpha", "common", "owned"),
      item("crown", "ring", "rare", "purchasable"),
    ];
    const pack = item("cosmeticPack", "starter", "rare", "purchasable", {
      cosmetic: {
        name: "starter",
        rarity: "rare",
        items: [
          { type: "skin", name: "alpha" },
          { type: "crown", name: "ring" },
        ],
      } as never,
      packItems: pieces,
    });
    const me = {
      player: { flares: ["skin:alpha"] },
    } as unknown as UserMeResponse;
    const sets = setProgress([pack], me);
    expect(sets).toHaveLength(1);
    expect(sets[0].progress.owned).toBe(1);
    expect(sets[0].progress.total).toBe(2);
    expect(sets[0].missing.map((m) => m.key)).toEqual(["crown:ring"]);
    expect(
      setProgress([pack], {
        player: { flares: [] },
      } as unknown as UserMeResponse),
    ).toEqual([]);
    expect(setProgress([pack], false)).toEqual([]);
  });

  it("deep-links each category to its store tab", () => {
    expect(storeHashFor(catalogue[2])).toContain("tab=cosmetics");
    expect(storeHashFor(catalogue[2])).toContain("item=skin%3Agamma");
    expect(storeHashFor(catalogue[4])).toContain("sub=crowns");
    expect(
      storeHashFor(item("effect", "x", "common", "purchasable")),
    ).toContain("tab=effects");
  });

  it("reports only items gained since the last visit", () => {
    expect(newlyOwned(null, ["a", "b"])).toEqual([]);
    expect(newlyOwned(["a"], ["a", "b"])).toEqual(["b"]);
  });

  it("features real purchasable items, rarest first", () => {
    expect(featuredItems(catalogue, 2).map((i) => i.key)).toEqual([
      "skin:gamma",
      "crown:ring",
    ]);
  });
});

describe("filters, sorting and search", () => {
  const groups: ItemGroup[] = catalogue.slice(0, 3).map((i) => [i]);
  const none = new Set<string>();
  const context = (equipped: string[] = []) => ({
    isEquipped: (g: ItemGroup) => equipped.includes(g[0].key),
    nameOf,
  });

  it("sorts newest first, rarest first, and A to Z", () => {
    const keys = (sort: "recent" | "rarity" | "name") =>
      queryGroups(groups, { ...DEFAULT_QUERY, sort }, context()).map(
        (g) => g[0].key,
      );
    expect(keys("recent")).toEqual(["skin:gamma", "skin:beta", "skin:alpha"]);
    expect(keys("rarity")).toEqual(["skin:gamma", "skin:beta", "skin:alpha"]);
    expect(keys("name")).toEqual(["skin:alpha", "skin:beta", "skin:gamma"]);
  });

  it("sorts by the date the player obtained each item, newest first, undated items last", () => {
    const dates: Record<string, number> = {
      "skin:alpha": 3000,
      "skin:beta": 9000,
    };
    const withDates = {
      ...context(),
      obtainedAt: (g: ItemGroup) => groupObtainedAt(g, dates),
    };
    const keys = queryGroups(
      groups,
      { ...DEFAULT_QUERY, sort: "recent" },
      withDates,
    ).map((g) => g[0].key);
    // beta (9000), alpha (3000), then gamma (no date).
    expect(keys).toEqual(["skin:beta", "skin:alpha", "skin:gamma"]);
  });

  it("takes the earliest date among a group's variants", () => {
    const variants = [catalogue[0], catalogue[1]];
    expect(
      groupObtainedAt(variants, {
        [catalogue[0].key]: 500,
        [catalogue[1].key]: 200,
      }),
    ).toBe(200);
    expect(groupObtainedAt(variants, undefined)).toBeNull();
    expect(groupObtainedAt(variants, {})).toBeNull();
  });

  it("calls an item new for a week", () => {
    const now = 10 * 24 * 3600 * 1000;
    expect(isNewlyObtained(now - 2 * 24 * 3600 * 1000, now)).toBe(true);
    expect(isNewlyObtained(now - 8 * 24 * 3600 * 1000, now)).toBe(false);
    expect(isNewlyObtained(null, now)).toBe(false);
    expect(isNewlyObtained(now + 1000, now)).toBe(false);
  });

  it("filters by rarity, equipped only and search", () => {
    const run = (q: Partial<typeof DEFAULT_QUERY>, eq: string[] = []) =>
      queryGroups(
        groups,
        { ...DEFAULT_QUERY, rarities: none, ...q },
        context(eq),
      ).map((g) => g[0].key);
    expect(run({ rarities: new Set(["epic"]) })).toEqual(["skin:beta"]);
    expect(run({ equippedOnly: true }, ["skin:alpha"])).toEqual(["skin:alpha"]);
    expect(run({ search: "  GAM " })).toEqual(["skin:gamma"]);
    expect(run({ search: "nothing" })).toEqual([]);
  });
});

describe("outfit actions", () => {
  beforeEach(() => {
    localStorage.clear();
    const settings = new UserSettings();
    for (const key of [
      PATTERN_KEY,
      FLAG_KEY,
      CROWN_KEY,
      EFFECTS_KEY,
      LOADOUTS_KEY,
      ACTIVE_LOADOUT_KEY,
    ]) {
      settings.removeCached(key);
    }
  });

  it("adds numbered slots that mirror what is worn, applies and deletes them", () => {
    const settings = new UserSettings();
    settings.setSelectedCrownName("ring");
    expect(addOutfit(settings)).toBe("01");
    expect(addOutfit(settings)).toBe("02");
    // The active slot mirrors what is worn, so 02 now holds no crown.
    settings.setSelectedCrownName(undefined);
    expect(applyOutfit(settings, "01")).toBe(true);
    expect(settings.getSelectedCrownName()).toBe("ring");
    expect(applyOutfit(settings, "01")).toBe(false);
    deleteOutfit(settings, "01");
    expect(settings.getLoadouts().map((l) => l.name)).toEqual(["02"]);
  });

  it("renames keeping the content and refuses blank or taken names", () => {
    const settings = new UserSettings();
    settings.setSelectedCrownName("ring");
    addOutfit(settings);
    addOutfit(settings);
    expect(renameOutfit(settings, "02", "  ")).toBe(false);
    expect(renameOutfit(settings, "02", "01")).toBe(false);
    expect(renameOutfit(settings, "02", "Parade")).toBe(true);
    expect(settings.getLoadout("Parade")?.crown).toBe("ring");
    expect(settings.getActiveLoadout()).toBe("Parade");
    expect(settings.getLoadout("02")).toBeNull();
  });

  it("resolves a stored outfit only to items the player owns", () => {
    const view = resolveOutfit(
      {
        name: "01",
        pattern: "skin:alpha",
        flag: null,
        crown: "ring",
        effects: { a: "b" },
      },
      catalogue,
      true,
    );
    expect(view.skin?.key).toBe("skin:alpha");
    expect(view.crown).toBeNull(); // the crown is only purchasable
    expect(view.effectCount).toBe(1);
    expect(view.active).toBe(true);
  });
});

describe("RarityCard", () => {
  let el: RarityCard;
  beforeEach(() => {
    el = document.createElement("rarity-card") as RarityCard;
    el.resolved = catalogue[1];
    document.body.appendChild(el);
  });
  afterEach(() => el.remove());

  async function render(props: Partial<RarityCard>) {
    Object.assign(el, { resolved: catalogue[1] }, props);
    await el.updateComplete;
  }

  it("exposes the rarity and the owned badge", async () => {
    await render({});
    expect(
      el.querySelector("[data-rarity-card]")!.getAttribute("data-rarity"),
    ).toBe("epic");
    expect(el.querySelector('[data-rarity-badge="owned"]')).toBeTruthy();
  });

  it("shows when the item was obtained and a New badge for a fresh one", async () => {
    await render({ obtainedAt: Date.UTC(2026, 11, 1), isNew: true });
    expect(el.querySelector("[data-rarity-obtained]")).toBeTruthy();
    expect(el.querySelector('[data-rarity-badge="new"]')).toBeTruthy();
    // The owned/equipped badge is still there next to it.
    expect(el.querySelector('[data-rarity-badge="owned"]')).toBeTruthy();
    await render({ obtainedAt: null, isNew: false });
    expect(el.querySelector("[data-rarity-obtained]")).toBeNull();
    expect(el.querySelector('[data-rarity-badge="new"]')).toBeNull();
  });

  it("marks the equipped card as pressed", async () => {
    await render({ equipped: true });
    expect(el.querySelector('[data-rarity-badge="equipped"]')).toBeTruthy();
    expect(
      el
        .querySelector("button[data-rarity-main]")!
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("shows a locked card without a pressed state and calls onActivate", async () => {
    const onActivate = vi.fn();
    await render({ resolved: catalogue[2], locked: true, onActivate });
    expect(el.querySelector('[data-rarity-badge="locked"]')).toBeTruthy();
    expect(
      el
        .querySelector("button[data-rarity-main]")!
        .hasAttribute("aria-pressed"),
    ).toBe(false);
    el.querySelector<HTMLButtonElement>("button[data-rarity-main]")!.click();
    expect(onActivate).toHaveBeenCalledWith(catalogue[2]);
  });

  it("is a plain tile when not interactive and renders price and action slots", async () => {
    const { html } = await import("lit");
    await render({
      interactive: false,
      priceContent: html`<b data-price>1</b>`,
      actionContent: html`<button data-action>Buy</button>`,
    });
    expect(el.querySelector("button[data-rarity-main]")).toBeNull();
    expect(el.querySelector("[data-price]")).toBeTruthy();
    expect(el.querySelector("[data-action]")).toBeTruthy();
  });
});

describe("CollectionProgress", () => {
  it("renders the count, the bar and chips that report their key", async () => {
    const el = document.createElement(
      "collection-progress",
    ) as CollectionProgress;
    const picked: string[] = [];
    Object.assign(el, {
      heading: "Skins",
      owned: 2,
      total: 8,
      maxChips: 1,
      missing: [
        { key: "a", label: "A" },
        { key: "b", label: "B" },
      ],
      onMissingActivate: (key: string) => picked.push(key),
    });
    document.body.appendChild(el);
    await el.updateComplete;
    const bar = el.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute("aria-valuenow")).toBe("2");
    expect(bar.getAttribute("aria-valuemax")).toBe("8");
    expect(
      el.querySelector<HTMLElement>("[data-progress-fill]")!.style.width,
    ).toBe("25%");
    expect(el.querySelectorAll("[data-missing-key]")).toHaveLength(1);
    el.querySelector<HTMLButtonElement>("[data-missing-more]")!.click();
    await el.updateComplete;
    el.querySelector<HTMLButtonElement>('[data-missing-key="b"]')!.click();
    expect(picked).toEqual(["b"]);
    el.remove();
  });

  it("shows no chips and the finished mark for a complete set", async () => {
    const el = document.createElement(
      "collection-progress",
    ) as CollectionProgress;
    Object.assign(el, { owned: 4, total: 4, missing: [] });
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.querySelector("[data-progress-missing]")).toBeNull();
    expect(el.querySelector("[data-progress-fill]")!.className).toContain(
      "bg-capital",
    );
    el.remove();
  });
});

describe("UnlockReveal", () => {
  afterEach(() => {
    reduceMotion.value = false;
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  async function mount(): Promise<UnlockReveal> {
    const el = document.createElement("unlock-reveal") as UnlockReveal;
    el.resolved = catalogue[1];
    document.body.appendChild(el);
    await el.updateComplete;
    return el;
  }

  it("shows an instant static card with no timer when motion is reduced", async () => {
    reduceMotion.value = true;
    vi.useFakeTimers();
    const el = await mount();
    const root = el.querySelector("[data-unlock-reveal]")!;
    expect(root.getAttribute("data-reveal-mode")).toBe("static");
    expect(root.getAttribute("data-settled")).toBe("true");
    expect(el.querySelector("[data-reveal-ray]")).toBeNull();
    expect(el.querySelector("[data-reveal-ring]")).toBeNull();
    expect((el as unknown as { timer: unknown }).timer).toBeNull();
  });

  it("animates, then settles after the duration or when skipped", async () => {
    vi.useFakeTimers();
    const el = await mount();
    const root = () => el.querySelector("[data-unlock-reveal]")!;
    expect(root().getAttribute("data-reveal-mode")).toBe("animated");
    expect(root().getAttribute("data-settled")).toBe("false");
    el.querySelector<HTMLButtonElement>("[data-reveal-close]")!.click(); // skip
    await el.updateComplete;
    expect(root().getAttribute("data-settled")).toBe("true");
  });

  it("settles by itself after 1.6 seconds and offers Equip now", async () => {
    vi.useFakeTimers();
    const el = await mount();
    const equipped: string[] = [];
    el.addEventListener("unlock-equip", (e) =>
      equipped.push((e as CustomEvent<ResolvedCosmetic>).detail.key),
    );
    vi.advanceTimersByTime(1700);
    await el.updateComplete;
    expect(
      el.querySelector("[data-unlock-reveal]")!.getAttribute("data-settled"),
    ).toBe("true");
    el.querySelector<HTMLButtonElement>("[data-reveal-primary]")!.click();
    expect(equipped).toEqual(["skin:beta"]);
  });
});

describe("SupportCreatorButton visibility rules", () => {
  const signedIn = (creator: unknown) =>
    ({ player: { creator } }) as unknown as UserMeResponse;

  it("is ready for a signed-in account and a hint otherwise", () => {
    expect(supportCreatorMode(signedIn(null))).toBe("ready");
    expect(supportCreatorMode(signedIn({ code: "x", displayName: "X" }))).toBe(
      "ready",
    );
    expect(supportCreatorMode(signedIn(undefined))).toBe("sign_in"); // guest
    expect(supportCreatorMode(false)).toBe("sign_in"); // logged out
  });

  it("opens the dialog only when ready, else goes to sign-in", async () => {
    const onSignIn = vi.fn();
    const el = document.createElement(
      "support-creator-button",
    ) as SupportCreatorButton;
    Object.assign(el, { userMe: false, onSignIn });
    document.body.appendChild(el);
    await el.updateComplete;
    el.querySelector<HTMLButtonElement>(
      "[data-support-creator-button]",
    )!.click();
    expect(onSignIn).toHaveBeenCalled();
    expect(el.querySelector("support-creator-dialog")).toBeNull();

    el.userMe = signedIn(null);
    await el.updateComplete;
    expect(
      el
        .querySelector("[data-support-creator-button]")!
        .getAttribute("data-mode"),
    ).toBe("ready");
    el.querySelector<HTMLButtonElement>(
      "[data-support-creator-button]",
    )!.click();
    await el.updateComplete;
    expect(el.querySelector("support-creator-dialog")).toBeTruthy();
    el.remove();
  });
});
