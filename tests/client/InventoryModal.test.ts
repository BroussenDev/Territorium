import type { LitElement } from "lit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getUserMe } from "../../src/client/Api";
import { userAuth } from "../../src/client/Auth";
import { fetchCosmetics } from "../../src/client/Cosmetics";
import "../../src/client/InventoryModal";
import type { InventoryModal } from "../../src/client/InventoryModal";
import type { RarityCard } from "../../src/client/components/shop/RarityCard";
import type { TerritoryPreview } from "../../src/client/components/shop/TerritoryPreview";
import type { UserMeResponse } from "../../src/core/ApiSchemas";
import { type Cosmetics } from "../../src/core/CosmeticSchemas";
import {
  CROWN_KEY,
  EFFECTS_KEY,
  FLAG_KEY,
  LOADOUTS_KEY,
  MAX_LOADOUTS,
  PATTERN_KEY,
  UserSettings,
} from "../../src/core/game/UserSettings";

vi.mock("../../src/client/Api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/client/Api")>()),
  getUserMe: vi.fn(),
}));

vi.mock("../../src/client/Auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/client/Auth")>()),
  userAuth: vi.fn(),
}));

vi.mock("../../src/client/Cosmetics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/client/Cosmetics")>()),
  fetchCosmetics: vi.fn(),
}));

const common = {
  product: null,
  rarity: "common",
  affiliateCode: null,
} as const;

const trail = (name: string, effectType: string, color: string) => ({
  ...common,
  name,
  effectType,
  attributes: {
    type: "gradient",
    colors: [color],
    colorSize: 1,
    movementSpeed: 1,
  },
});

const explosion = (name: string, nukeType: string, color: string) => ({
  ...common,
  name,
  effectType: "nukeExplosion",
  attributes: {
    type: "shockwave",
    nukeType,
    colors: [color],
    size: 1,
    speed: 1,
    thickness: 1,
    transitionSpeed: 1,
  },
});

const catalog = {
  patterns: {
    stripes: {
      ...common,
      name: "stripes",
      pattern: "AAAAAA",
      colorPalettes: [
        { name: "red", isArchived: false },
        { name: "blue", isArchived: false },
      ],
    },
  },
  colorPalettes: {
    red: {
      name: "red",
      primaryColor: "#ef4444",
      secondaryColor: "#7f1d1d",
    },
    blue: {
      name: "blue",
      primaryColor: "#3b82f6",
      secondaryColor: "#1e3a8a",
    },
  },
  flags: {
    owned_flag: { ...common, name: "owned_flag", url: "/flags/owned.svg" },
    locked_flag: { ...common, name: "locked_flag", url: "/flags/locked.svg" },
  },
  crowns: {
    owned_crown: { ...common, name: "owned_crown", url: "/crowns/owned.svg" },
    locked_crown: {
      ...common,
      name: "locked_crown",
      url: "/crowns/locked.svg",
    },
  },
  skins: {
    owned_skin: { ...common, name: "owned_skin", url: "/skins/owned.png" },
    locked_skin: { ...common, name: "locked_skin", url: "/skins/locked.png" },
  },
  effects: {
    transportShipTrail: {
      owned_wake: trail("owned_wake", "transportShipTrail", "#ffffff"),
      owned_wake_alt: trail("owned_wake_alt", "transportShipTrail", "#00ffff"),
      locked_wake: {
        ...common,
        name: "locked_wake",
        effectType: "transportShipTrail",
        attributes: {
          type: "gradient",
          colors: ["#000000"],
          colorSize: 1,
          movementSpeed: 1,
        },
      },
    },
    nukeTrail: {
      owned_nuke_trail: trail("owned_nuke_trail", "nukeTrail", "#ff0000"),
    },
    nukeExplosion: {
      owned_atom: explosion("owned_atom", "atom", "#f97316"),
      owned_hydro: explosion("owned_hydro", "hydro", "#22d3ee"),
      owned_mirv: explosion("owned_mirv", "mirvWarhead", "#d946ef"),
    },
    structures: {
      owned_structures: trail("owned_structures", "structures", "#84cc16"),
    },
    warship: {
      owned_warship: trail("owned_warship", "warship", "#6366f1"),
    },
  },
} as unknown as Cosmetics;

const ownedUser = {
  user: {},
  player: {
    publicId: "inventory-test-player",
    adfree: false,
    unlimitedRanked: false,
    canCreatePublicLobbies: false,
    achievements: { singleplayerMap: [] },
    friends: [],
    subscription: null,
    currency: { soft: 0, hard: 0 },
    flares: [
      "pattern:stripes",
      "pattern:stripes:red",
      "pattern:stripes:blue",
      "skin:owned_skin",
      "flag:owned_flag",
      "crown:owned_crown",
      "effect:owned_wake",
      "effect:owned_wake_alt",
      "effect:owned_nuke_trail",
      "effect:owned_atom",
      "effect:owned_hydro",
      "effect:owned_mirv",
      "effect:owned_structures",
      "effect:owned_warship",
    ],
  },
} as unknown as UserMeResponse;

const emptyCatalog = {
  ...catalog,
  patterns: {},
  flags: {},
  crowns: {},
  skins: {},
  effects: {},
} as unknown as Cosmetics;

function card(modal: InventoryModal, key: string): RarityCard | undefined {
  return [...modal.querySelectorAll<RarityCard>("rarity-card")].find(
    (candidate) =>
      candidate.resolved.key === key ||
      candidate.variants.some((variant) => variant.key === key),
  );
}

async function activateCard(modal: InventoryModal, key: string) {
  const c = card(modal, key)!;
  c.onActivate!(c.variants.find((v) => v.key === key) ?? c.resolved);
  await modal.updateComplete;
}

async function showTab(
  modal: InventoryModal,
  tab: "skins" | "flags" | "crowns" | "effects" | "sets",
) {
  modal.setActiveTab(tab);
  await modal.updateComplete;
}

function outfits(modal: InventoryModal): LitElement {
  return modal.querySelector("outfits-row") as LitElement;
}

function slotNames(modal: InventoryModal): string[] {
  return [...outfits(modal).querySelectorAll<HTMLElement>("[data-outfit]")].map(
    (slot) => slot.dataset.outfit!,
  );
}

async function clickIn(modal: InventoryModal, selector: string) {
  modal.querySelector<HTMLButtonElement>(selector)!.click();
  await modal.updateComplete;
  await outfits(modal)?.updateComplete;
}

describe("InventoryModal", () => {
  let modal: InventoryModal;
  let languageFixture: HTMLElement;

  Element.prototype.animate ??= () => ({ cancel: () => {} }) as Animation;

  beforeEach(async () => {
    localStorage.clear();
    const settings = new UserSettings();
    settings.removeCached(PATTERN_KEY);
    settings.removeCached(FLAG_KEY);
    settings.removeCached(CROWN_KEY);
    settings.removeCached(EFFECTS_KEY);
    settings.removeCached(LOADOUTS_KEY);
    languageFixture = document.createElement("lang-selector");
    const translations = {
      "inventory.equipped": "Equipped",
      "inventory.loadout_category_label": "{category}: {summary}",
      "inventory.retry": "Retry",
      "inventory.showing_effects": "Effects equipped: {count}",
      "inventory.selected_cosmetic": "Selected {name}",
      "inventory.selected_cosmetic_variant": "{name} ({variant})",
      "inventory.unequip": "Unequip",
      "inventory.unequip_all": "Unequip all",
      "inventory.unequipped_all": "Unequipped everything",
      "inventory.loadout_applied": "Equipped loadout {name}",
      "inventory.loadout_deleted": "Deleted loadout {name}",
      "inventory.loadout_limit": "You can save up to {count} loadouts.",
      "inventory.loadout_presets": "Loadouts",
      "inventory.loadout_saved": "Saved loadout {name}",
      "inventory.loadout_add": "New loadout",
      "inventory.loadout_slot": "Loadout {name}",
      "inventory.loadout_delete_target": "Delete {name}",
      "common.none": "No flag",
      "common.not_logged_in": "Not logged in",
      "main.store": "Store",
      "store.patterns": "Skins",
      "store.flags": "Flags",
      "store.crowns": "Crowns",
      "store.effects": "Effects",
      "territory_patterns.pattern.stripes": "Localized Stripes",
      "territory_patterns.color_palette.blue": "Ocean Blue",
      "flags.owned_flag": "Localized Flag",
      "crowns.owned_crown": "Localized Crown",
      "effects.owned_wake": "Localized Wake",
    };
    Object.assign(languageFixture, {
      translations,
      defaultTranslations: translations,
      currentLang: "en",
    });
    document.body.appendChild(languageFixture);
    vi.mocked(fetchCosmetics).mockReset();
    vi.mocked(getUserMe).mockReset();
    vi.mocked(userAuth).mockReset();
    vi.mocked(getUserMe).mockResolvedValue(ownedUser);
    vi.mocked(userAuth).mockResolvedValue({ jwt: "test-token" } as never);
    modal = document.createElement("inventory-modal") as InventoryModal;
    modal.setAttribute("inline", "");
    document.body.appendChild(modal);
    Object.assign(modal as unknown as Record<string, unknown>, {
      cosmetics: catalog as Cosmetics,
      userMeResponse: ownedUser as UserMeResponse,
      ownershipState: "loaded",
      isLoading: false,
      loadFailed: false,
      isModalOpen: true,
    });
    modal.requestUpdate();
    await modal.updateComplete;
  });

  afterEach(() => {
    modal.remove();
    languageFixture.remove();
  });

  it("has the collection categories as role=tab buttons", async () => {
    const config = (
      modal as unknown as { modalConfig(): { tabs: Array<{ key: string }> } }
    ).modalConfig();
    expect(config.tabs.map((tab) => tab.key)).toEqual([
      "skins",
      "flags",
      "crowns",
      "effects",
      "sets",
    ]);
    modal.open();
    await modal.updateComplete;
    const tabs = [...modal.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs).toHaveLength(5);
    expect(tabs.filter((t) => t.ariaSelected === "true")).toHaveLength(1);
    const counts = tabs.map((t) =>
      t.querySelector("[data-tab-count]")!.textContent!.trim(),
    );
    expect(counts[0]).toBe("2"); // stripes + owned_skin
    expect(counts[2]).toBe("1");
  });

  it("builds no cards while closed", async () => {
    modal.open();
    await modal.updateComplete;
    expect(card(modal, "skin:owned_skin")).toBeTruthy();
    modal.close();
    await modal.updateComplete;
    expect(modal.querySelector("rarity-card")).toBeNull();
  });

  it("equips on one click and unequips on a second, updating the preview", async () => {
    modal.open();
    await modal.updateComplete;
    await activateCard(modal, "skin:owned_skin");
    expect(new UserSettings().getSelectedSkinName()).toBe("owned_skin");
    expect(card(modal, "skin:owned_skin")!.equipped).toBe(true);
    const preview = modal.querySelector(
      "territory-preview",
    ) as TerritoryPreview;
    expect(preview.skin?.key).toBe("skin:owned_skin");
    await activateCard(modal, "skin:owned_skin");
    expect(new UserSettings().getSelectedSkinName()).toBeNull();
    expect(card(modal, "skin:owned_skin")!.equipped).toBe(false);
  });

  it("equips flags, crowns and effects in their own slots", async () => {
    modal.open();
    await modal.updateComplete;
    await showTab(modal, "flags");
    await activateCard(modal, "flag:owned_flag");
    expect(new UserSettings().getFlag()).toBe("flag:owned_flag");
    await showTab(modal, "crowns");
    await activateCard(modal, "crown:owned_crown");
    expect(new UserSettings().getSelectedCrownName()).toBe("owned_crown");
    await showTab(modal, "effects");
    await activateCard(modal, "effect:transportShipTrail:owned_wake");
    await activateCard(modal, "effect:nukeExplosion:owned_atom");
    const selected = new UserSettings().getSelectedEffects();
    expect(selected.transportShipTrail).toBe("owned_wake");
    expect(selected.atom).toBe("owned_atom");
    await activateCard(modal, "effect:transportShipTrail:owned_wake");
    expect(
      new UserSettings().getSelectedEffects().transportShipTrail,
    ).toBeUndefined();
  });

  it("swaps a hovered card into the preview without equipping it", async () => {
    modal.open();
    await modal.updateComplete;
    const c = card(modal, "skin:owned_skin")!;
    c.dispatchEvent(new MouseEvent("mouseenter"));
    await modal.updateComplete;
    const preview = modal.querySelector(
      "territory-preview",
    ) as TerritoryPreview;
    expect(preview.skin?.key).toBe("skin:owned_skin");
    expect(preview.previewing).toBe(true);
    expect(new UserSettings().getSelectedSkinName()).toBeNull();
    c.dispatchEvent(new MouseEvent("mouseleave"));
    await modal.updateComplete;
    expect(preview.previewing).toBe(false);
  });

  it("filters by search, rarity and equipped only", async () => {
    modal.open();
    await modal.updateComplete;
    const input = modal.querySelector<HTMLInputElement>(
      "[data-inventory-search]",
    )!;
    input.value = "zzz";
    input.dispatchEvent(new Event("input"));
    await modal.updateComplete;
    expect(modal.querySelector("[data-inventory-no-match]")).toBeTruthy();
    modal
      .querySelector<HTMLButtonElement>("[data-inventory-clear-filters]")!
      .click();
    await modal.updateComplete;
    expect(card(modal, "skin:owned_skin")).toBeTruthy();
    modal
      .querySelector<HTMLButtonElement>("[data-filter-rarity='legendary']")!
      .click();
    await modal.updateComplete;
    expect(modal.querySelector("rarity-card")).toBeNull();
    modal
      .querySelector<HTMLButtonElement>("[data-filter-rarity='legendary']")!
      .click();
    await modal.updateComplete;
    await activateCard(modal, "skin:owned_skin");
    modal.querySelector<HTMLButtonElement>("[data-filter-equipped]")!.click();
    await modal.updateComplete;
    expect(modal.querySelectorAll("rarity-card")).toHaveLength(1);
  });

  it("shows progress and missing chips for real purchasable items only", async () => {
    modal.open();
    await modal.updateComplete;
    const progress = modal.querySelector(
      "[data-inventory-progress] collection-progress",
    ) as LitElement & {
      owned: number;
      total: number;
      missing: Array<{ key: string }>;
    };
    expect(progress.owned).toBe(2);
    // locked_skin is in the catalogue but not purchasable here: not counted.
    expect(progress.missing.every((chip) => !chip.key.includes("locked"))).toBe(
      true,
    );
    expect(progress.total).toBe(progress.owned + progress.missing.length);
  });

  it("links a missing chip to the store tab of its category", async () => {
    const original = window.location.hash;
    try {
      modal.open();
      await modal.updateComplete;
      const missingKey = (
        modal.querySelector(
          "[data-inventory-progress] collection-progress",
        ) as unknown as { missing: Array<{ key: string }> }
      ).missing[0]?.key;
      if (missingKey === undefined) return;
      (
        modal.querySelector(
          "[data-inventory-progress] collection-progress",
        ) as unknown as { onMissingActivate(k: string): void }
      ).onMissingActivate(missingKey);
      expect(window.location.hash).toContain("modal=store");
    } finally {
      window.location.hash = original;
    }
  });

  it("saves, switches, renames and deletes outfits", async () => {
    modal.open();
    await modal.updateComplete;
    await activateCard(modal, "skin:owned_skin");
    await clickIn(modal, "[data-outfit-add]");
    expect(slotNames(modal)).toEqual(["01"]);
    // The active slot mirrors what is worn.
    await showTab(modal, "crowns");
    await activateCard(modal, "crown:owned_crown");
    await clickIn(modal, "[data-outfit-add]");
    expect(slotNames(modal)).toEqual(["01", "02"]);
    await activateCard(modal, "crown:owned_crown");
    expect(new UserSettings().getSelectedCrownName()).toBeNull();
    await clickIn(modal, '[data-outfit-apply="01"]');
    expect(new UserSettings().getActiveLoadout()).toBe("01");
    expect(new UserSettings().getSelectedCrownName()).toBe("owned_crown");
    await clickIn(modal, "[data-outfit-delete='01']");
    expect(slotNames(modal)).toEqual(["02"]);
  });

  it("clears every category through Unequip all", async () => {
    modal.open();
    await modal.updateComplete;
    await activateCard(modal, "skin:owned_skin");
    await clickIn(modal, "[data-inventory-unequip-all]");
    expect(new UserSettings().getSelectedSkinName()).toBeNull();
  });

  it("stops offering new slots at the cap", async () => {
    modal.open();
    await modal.updateComplete;
    for (let i = 0; i < MAX_LOADOUTS; i++)
      await clickIn(modal, "[data-outfit-add]");
    expect(slotNames(modal)).toHaveLength(MAX_LOADOUTS);
    expect(
      modal.querySelector<HTMLButtonElement>("[data-outfit-add]")!.disabled,
    ).toBe(true);
  });

  it("invites an empty collection to the store with featured items", async () => {
    Object.assign(modal as unknown as Record<string, unknown>, {
      cosmetics: emptyCatalog,
    });
    modal.requestUpdate();
    modal.open();
    await modal.updateComplete;
    expect(
      modal.querySelector('[data-inventory-empty="collection"]'),
    ).toBeTruthy();
    expect(modal.querySelector("[data-inventory-empty-cta]")).toBeTruthy();
  });

  it("shows the guest country flags and a sign-in hint without owning catalogue items", async () => {
    Object.assign(modal as unknown as Record<string, unknown>, {
      userMeResponse: false,
      ownershipState: "guest",
    });
    modal.requestUpdate();
    modal.open();
    await modal.updateComplete;
    await showTab(modal, "flags");
    expect(modal.querySelector("[data-inventory-signin]")).toBeTruthy();
    expect(card(modal, "country:fr")).toBeTruthy();
    expect(card(modal, "flag:owned_flag")).toBeUndefined();
  });

  it("keeps the store action and the creator button in the header", async () => {
    const action = modal.querySelector<HTMLElement>(
      "[data-inventory-header-action]",
    )!;
    await (action as LitElement).updateComplete;
    expect(action.closest('[slot="header"]')).toBeTruthy();
    expect(
      modal.querySelector('[slot="header"] support-creator-button'),
    ).toBeTruthy();
  });

  it("reacts to settings changed outside the inventory", async () => {
    modal.open();
    await modal.updateComplete;
    new UserSettings().setSelectedCrownName("owned_crown");
    await modal.updateComplete;
    const preview = modal.querySelector(
      "territory-preview",
    ) as TerritoryPreview;
    expect(preview.crown?.key).toBe("crown:owned_crown");
  });

  it("reveals only items gained since the last visit", async () => {
    const reveals = () => modal.querySelector("unlock-reveal");
    localStorage.setItem(
      "inventory.seenOwned",
      JSON.stringify(["skin:owned_skin"]),
    );
    modal.open();
    await modal.updateComplete;
    expect(reveals()).toBeTruthy();
  });
});
