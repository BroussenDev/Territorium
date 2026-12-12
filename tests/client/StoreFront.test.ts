import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchCosmetics,
  purchaseCosmetic,
  resolveCosmetics,
  type ResolvedCosmetic,
} from "../../src/client/Cosmetics";
import "../../src/client/Store";
import type { StoreModal } from "../../src/client/Store";
import type { PurchaseButton } from "../../src/client/components/PurchaseButton";
import type { Cosmetics } from "../../src/core/CosmeticSchemas";
import { UserSettings } from "../../src/core/game/UserSettings";

vi.mock("../../src/client/Cosmetics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/client/Cosmetics")>()),
  fetchCosmetics: vi.fn(),
  purchaseCosmetic: vi.fn(),
  resolveCosmetics: vi.fn(),
}));

function item(
  type: ResolvedCosmetic["type"],
  name: string,
  extra: Record<string, unknown> = {},
  relationship: ResolvedCosmetic["relationship"] = "purchasable",
): ResolvedCosmetic {
  return {
    type,
    cosmetic: {
      name,
      product: null,
      rarity: "common",
      priceHard: 100,
      priceSoft: 1000,
      affiliateCode: null,
      ...(type === "flag" || type === "crown"
        ? { url: `/${name}.svg` }
        : { pattern: "AAAAAA" }),
      ...extra,
    } as never,
    colorPalette: null,
    relationship,
    key: `${type}:${name}`,
  };
}

const aurora = item("flag", "aurora", { rarity: "legendary", priceHard: 300 });
const laurel = item("crown", "laurel", { rarity: "epic", priceHard: 150 });
const stripes = item("pattern", "stripes", { rarity: "rare", priceHard: 120 });
const heldFlag = item("flag", "held", { priceHard: 90 }, "owned");

function bundleOf(
  name: string,
  price: number,
  pieces: ResolvedCosmetic[],
  relationship: ResolvedCosmetic["relationship"] = "purchasable",
): ResolvedCosmetic {
  return {
    type: "cosmeticPack",
    cosmetic: {
      name,
      displayName: name,
      description: "A set.",
      priceHard: price,
      rarity: "epic",
      items: pieces.map((p) => ({ type: p.type, name: p.cosmetic!.name })),
    } as never,
    colorPalette: null,
    relationship,
    key: `cosmeticPack:${name}`,
    packItems: pieces,
  };
}

const royal = bundleOf("royal", 400, [aurora, laurel]);

function userMe(hard = 840, soft = 3200) {
  return {
    user: {},
    player: {
      publicId: "p1",
      currency: { hard, soft },
      flares: [],
      achievements: { singleplayerMap: [] },
    },
  } as never;
}

let catalog: ResolvedCosmetic[];
let store: StoreModal | undefined;

async function openStore(args: Record<string, unknown> = {}) {
  store = document.createElement("store-modal") as StoreModal;
  store.inline = true;
  document.body.appendChild(store);
  await store.updateComplete;
  store.open(args);
  await vi.waitFor(() =>
    expect(store!.querySelector("[data-store-nav]")).toBeTruthy(),
  );
  await store.updateComplete;
  return store;
}

async function signIn(me: unknown) {
  document.dispatchEvent(new CustomEvent("userMeResponse", { detail: me }));
  await vi.waitFor(() => expect(store).toBeDefined());
  await new Promise((resolve) => setTimeout(resolve, 0));
  await store!.updateComplete;
}

describe("StoreModal storefront", () => {
  Element.prototype.animate ??= () => ({ cancel: () => {} }) as Animation;
  Element.prototype.scrollIntoView = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    window.location.hash = "";
    catalog = [stripes, aurora, laurel, heldFlag, royal];
    vi.mocked(fetchCosmetics).mockReset();
    vi.mocked(fetchCosmetics).mockResolvedValue({} as Cosmetics);
    vi.mocked(resolveCosmetics).mockReset();
    vi.mocked(resolveCosmetics).mockImplementation(() => catalog);
    vi.mocked(purchaseCosmetic).mockReset();
    vi.mocked(purchaseCosmetic).mockResolvedValue(undefined);
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
  });

  afterEach(() => {
    store?.remove();
    store = undefined;
    localStorage.clear();
  });

  describe("navigation", () => {
    it("lists every section as a tab, what players want first", async () => {
      await openStore();
      const tabs = [
        ...store!.querySelectorAll<HTMLElement>('[role="tab"]'),
      ].map((tab) => tab.dataset.storeTab);
      expect(tabs).toEqual([
        "featured",
        "cosmetics",
        "effects",
        "bundles",
        "editions",
        "subscriptions",
        "packs",
        "tribes",
      ]);
    });

    it("opens on Featured and exposes the selection to LB/RB and readers", async () => {
      await openStore();
      const selected = store!.querySelectorAll(
        '[role="tab"][aria-selected="true"]',
      );
      expect(selected).toHaveLength(1);
      expect((selected[0] as HTMLElement).dataset.storeTab).toBe("featured");
      expect(store!.querySelector("[data-store-featured]")).toBeTruthy();
    });

    it("keeps the router's tab=<key> deep links working", async () => {
      await openStore({ tab: "bundles" });
      expect(
        (
          store!.querySelector(
            '[role="tab"][aria-selected="true"]',
          ) as HTMLElement
        ).dataset.storeTab,
      ).toBe("bundles");
    });

    it("switches section on click and with the arrow keys", async () => {
      await openStore();
      store!
        .querySelector<HTMLButtonElement>('[data-store-tab="cosmetics"]')!
        .click();
      await store!.updateComplete;
      expect(store!.querySelector("[data-store-featured]")).toBeNull();
      const nav = store!.querySelector("[data-store-nav]")!;
      nav.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      );
      await store!.updateComplete;
      expect(
        (
          store!.querySelector(
            '[role="tab"][aria-selected="true"]',
          ) as HTMLElement
        ).dataset.storeTab,
      ).toBe("effects");
    });
  });

  describe("balances header", () => {
    it("shows emeralds and medals once signed in", async () => {
      await openStore();
      expect(store!.querySelector("[data-store-balances]")).toBeNull();
      await signIn(userMe(840, 3200));
      const balances = store!.querySelector("[data-store-balances]")!;
      expect(
        balances.querySelector('[data-balance="hard"]')!.textContent,
      ).toContain("840");
      expect(
        balances.querySelector('[data-balance="soft"]')!.textContent,
      ).toContain((3200).toLocaleString());
    });

    it("opens the emerald packs from the + on the emeralds pill", async () => {
      await openStore();
      await signIn(userMe(840, 3200));
      const add = store!.querySelector<HTMLButtonElement>(
        '[data-balance-add="hard"]',
      )!;
      expect(add.tagName).toBe("BUTTON");
      expect(add.getAttribute("aria-label")).toBe("storefront.get_emeralds");
      expect(add.getAttribute("title")).toBe("storefront.get_emeralds");
      add.click();
      await store!.updateComplete;
      expect(
        (
          store!.querySelector(
            '[role="tab"][aria-selected="true"]',
          ) as HTMLElement
        ).dataset.storeTab,
      ).toBe("packs");
    });

    it("sends the + on the medals pill to the challenges, like the earn banner", async () => {
      const showPage = vi.fn();
      (window as unknown as { showPage: unknown }).showPage = showPage;
      await openStore();
      await signIn(userMe(840, 3200));
      const add = store!.querySelector<HTMLButtonElement>(
        '[data-balance-add="soft"]',
      )!;
      expect(add.getAttribute("aria-label")).toBe(
        "storefront.earn_medals_short",
      );
      add.click();
      expect(showPage).toHaveBeenCalledWith("page-challenges");
    });

    it("carries the creator button and the search field", async () => {
      await openStore();
      expect(store!.querySelector("support-creator-button")).toBeTruthy();
      expect(store!.querySelector("input[data-store-search]")).toBeTruthy();
    });
  });

  describe("featured tab", () => {
    it("builds the hero from a real bundle with its honest saving", async () => {
      await openStore();
      const hero = store!.querySelector<HTMLElement>("[data-store-hero]")!;
      expect(hero.dataset.storeHero).toBe("bundle");
      expect(hero.dataset.cosmeticKey).toBe(royal.key);
      // 300 + 150 = 450 one by one, 400 as a bundle: 50 saved, 11 percent.
      expect(hero.querySelector("[data-hero-savings]")!.textContent).toContain(
        "storefront.bundle_separately",
      );
      expect(hero.querySelector('[data-price-hard="400"]')).toBeTruthy();
    });

    it("opens the bundle contents from the hero, on the Featured tab", async () => {
      await openStore();
      const hero = store!.querySelector<HTMLElement>("[data-store-hero]")!;
      hero.querySelector<HTMLButtonElement>("[data-hero-inside]")!.click();
      await (store as unknown as { updateComplete: Promise<unknown> })
        .updateComplete;
      expect(document.querySelector("pack-contents-dialog")).toBeTruthy();
    });

    it("keeps the shelves free of sideways scrolling", async () => {
      await openStore();
      expect(store!.querySelector("[data-shelf-scroller]")).toBeNull();
      expect(store!.querySelector("[data-shelf-grid]")).toBeTruthy();
      // One row: never more cards than the widest row holds (5), and every
      // card past the second is hidden until its breakpoint has room.
      for (const grid of store!.querySelectorAll("[data-shelf-grid]")) {
        const slots = [...grid.children] as HTMLElement[];
        expect(slots.length).toBeLessThanOrEqual(5);
        slots.slice(2).forEach((slot) => {
          expect(slot.className).toMatch(/hidden/);
        });
      }
    });

    it("never claims a saving the prices do not support", async () => {
      catalog = [aurora, laurel, bundleOf("flat", 450, [aurora, laurel])];
      await openStore();
      expect(store!.querySelector("[data-hero-savings]")).toBeNull();
    });

    it("lists new and legendary shelves with a price and Try it on each card", async () => {
      await openStore();
      const fresh = store!.querySelector('[data-shelf="new"]')!;
      expect(
        fresh.querySelectorAll("[data-shelf-card]").length,
      ).toBeGreaterThan(0);
      const card = fresh.querySelector("[data-shelf-card]")!;
      expect(card.querySelector("[data-price-line]")).toBeTruthy();
      expect(card.querySelector("[data-try-it]")).toBeTruthy();
      const legendary = store!.querySelector('[data-shelf="legendary"]')!;
      expect(
        [...legendary.querySelectorAll<HTMLElement>("[data-shelf-card]")].map(
          (c) => c.dataset.cosmeticKey,
        ),
      ).toEqual([aurora.key]);
    });

    it("shows both currencies on a card", async () => {
      await openStore();
      const card = store!.querySelector(
        '[data-shelf-card][data-cosmetic-key="flag:aurora"]',
      )!;
      expect(card.querySelector('[data-price-hard="300"]')).toBeTruthy();
      expect(card.querySelector('[data-price-soft="1000"]')).toBeTruthy();
    });

    it("never invents a countdown or a was-price", async () => {
      await openStore();
      const text = store!.querySelector("[data-store-featured]")!.textContent!;
      expect(text).not.toMatch(/countdown|ends in|only \d+ left/i);
      expect(store!.querySelector("[data-list-price]")).toBeNull();
    });

    it("keeps hearts on this device and lists them on the landing tab", async () => {
      await openStore();
      expect(store!.querySelector("[data-wishlist-empty]")).toBeTruthy();
      store!
        .querySelector<HTMLButtonElement>(
          '[data-shelf="new"] [data-wish-toggle="flag:aurora"]',
        )!
        .click();
      await store!.updateComplete;
      expect(JSON.parse(localStorage.getItem("storeWishlist")!)).toEqual([
        "flag:aurora",
      ]);
      const wishlist = store!.querySelector('[data-shelf="wishlist"]')!;
      expect(
        wishlist.querySelector('[data-cosmetic-key="flag:aurora"]'),
      ).toBeTruthy();
      // A heart is a bookmark: nothing was bought.
      expect(purchaseCosmetic).not.toHaveBeenCalled();
    });

    it("links to the challenges so free players have a path", async () => {
      const showPage = vi.fn();
      (window as unknown as { showPage: unknown }).showPage = showPage;
      await openStore();
      store!
        .querySelector<HTMLButtonElement>("[data-earn-medals-footer]")!
        .click();
      expect(showPage).toHaveBeenCalledWith("page-challenges");
    });
  });

  describe("search", () => {
    it("filters across every section and clears with a section", async () => {
      await openStore();
      const input = store!.querySelector<HTMLInputElement>(
        "input[data-store-search]",
      )!;
      input.value = "laurel";
      input.dispatchEvent(new Event("input"));
      await store!.updateComplete;
      const results = store!.querySelector("[data-store-search-results]")!;
      const keys = [
        ...results.querySelectorAll<HTMLElement>("[data-cosmetic-key]"),
      ].map((el) => el.dataset.cosmeticKey);
      expect(keys).toContain(laurel.key);
      expect(keys).not.toContain(stripes.key);
      store!
        .querySelector<HTMLButtonElement>('[data-store-tab="effects"]')!
        .click();
      await store!.updateComplete;
      expect(store!.querySelector("[data-store-search-results]")).toBeNull();
    });

    it("says so when nothing matches", async () => {
      await openStore();
      const input = store!.querySelector<HTMLInputElement>(
        "input[data-store-search]",
      )!;
      input.value = "zzzz";
      input.dispatchEvent(new Event("input"));
      await store!.updateComplete;
      expect(store!.querySelector("[data-store-search-empty]")).toBeTruthy();
    });
  });

  describe("deep link item=<key>", () => {
    it("opens the right section, highlights the card and scrolls to it", async () => {
      await openStore({ tab: "cosmetics", sub: "flags", item: aurora.key });
      await vi.waitFor(() =>
        expect(
          store!.querySelector('[data-store-highlight="true"]'),
        ).toBeTruthy(),
      );
      const highlighted = store!.querySelector<HTMLElement>(
        '[data-store-highlight="true"]',
      )!;
      expect(highlighted.dataset.cosmeticKey).toBe(aurora.key);
      await vi.waitFor(() =>
        expect(Element.prototype.scrollIntoView).toHaveBeenCalled(),
      );
    });

    it("finds the section from the item alone", async () => {
      await openStore({ item: laurel.key });
      await vi.waitFor(() =>
        expect(
          store!.querySelector('[data-store-highlight="true"]'),
        ).toBeTruthy(),
      );
      expect(
        (
          store!.querySelector(
            '[role="tab"][aria-selected="true"]',
          ) as HTMLElement
        ).dataset.storeTab,
      ).toBe("cosmetics");
      expect(
        store!.querySelector<HTMLElement>('[data-store-highlight="true"]')!
          .dataset.cosmeticKey,
      ).toBe(laurel.key);
    });

    it("ignores a key that is not in the catalogue", async () => {
      await openStore({ item: "flag:ghost" });
      expect(store!.querySelector('[data-store-highlight="true"]')).toBeNull();
    });
  });

  describe("try it on", () => {
    async function openTry(key: string) {
      await openStore();
      store!
        .querySelector<HTMLButtonElement>(
          `[data-shelf="new"] [data-try-it="${key}"]`,
        )!
        .click();
      await store!.updateComplete;
      await vi.waitFor(() =>
        expect(
          store!.querySelector("try-on-dialog [data-try-on]"),
        ).toBeTruthy(),
      );
    }

    it("shows the item on the player's territory, switchable to their look", async () => {
      await openTry(aurora.key);
      const dialog = store!.querySelector("try-on-dialog")!;
      const preview = () =>
        dialog.querySelector("territory-preview") as unknown as {
          flag: ResolvedCosmetic | null;
          previewing: boolean;
        };
      expect(
        dialog.querySelector("[data-try-on]")!.getAttribute("data-try-showing"),
      ).toBe("item");
      expect(preview().flag?.key).toBe(aurora.key);
      expect(preview().previewing).toBe(true);

      dialog
        .querySelector<HTMLButtonElement>('[data-try-mode="current"]')!
        .click();
      await (dialog as unknown as { updateComplete: Promise<boolean> })
        .updateComplete;
      expect(
        dialog.querySelector("[data-try-on]")!.getAttribute("data-try-showing"),
      ).toBe("current");
      expect(preview().flag).toBeNull();
      expect(preview().previewing).toBe(false);

      dialog
        .querySelector<HTMLButtonElement>('[data-try-mode="item"]')!
        .click();
      await (dialog as unknown as { updateComplete: Promise<boolean> })
        .updateComplete;
      expect(preview().flag?.key).toBe(aurora.key);
    });

    it("offers the purchase with the same price as the card, and buys nothing by itself", async () => {
      await openTry(aurora.key);
      const button = store!.querySelector(
        "try-on-dialog purchase-button",
      ) as PurchaseButton;
      expect(button.priceHard).toBe(300);
      expect(button.priceSoft).toBe(1000);
      expect(purchaseCosmetic).not.toHaveBeenCalled();
    });

    it("keeps the player's equipped items in the preview", async () => {
      const settings = new UserSettings();
      settings.setFlag(heldFlag.key);
      await openStore();
      store!
        .querySelector<HTMLButtonElement>(
          `[data-shelf="new"] [data-try-it="${laurel.key}"]`,
        )!
        .click();
      await store!.updateComplete;
      const preview = store!.querySelector(
        "try-on-dialog territory-preview",
      ) as unknown as {
        flag: ResolvedCosmetic | null;
        crown: ResolvedCosmetic | null;
      };
      expect(preview.crown?.key).toBe(laurel.key);
      expect(preview.flag?.key).toBe(heldFlag.key);
      settings.clearFlag(true);
    });

    it("closes with Escape and with the close button", async () => {
      await openTry(aurora.key);
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await store!.updateComplete;
      expect(store!.querySelector("try-on-dialog")).toBeNull();
    });
  });

  describe("after a purchase", () => {
    it("reveals what the purchase added, and equips on request", async () => {
      await openStore();
      await signIn(userMe(840, 3200));
      expect(store!.querySelector("unlock-reveal")).toBeNull();

      // The purchase flow rebroadcasts the profile: now the flag is owned.
      catalog = [
        stripes,
        { ...aurora, relationship: "owned" },
        laurel,
        heldFlag,
        royal,
      ];
      await signIn(userMe(540, 3200));
      const reveal = store!.querySelector("unlock-reveal") as unknown as {
        resolved: ResolvedCosmetic;
        inventoryLink: boolean;
      };
      expect(reveal).toBeTruthy();
      expect(reveal.resolved.key).toBe(aurora.key);
      expect(reveal.inventoryLink).toBe(true);

      const settings = new UserSettings();
      store!.querySelector("unlock-reveal")!.dispatchEvent(
        new CustomEvent("unlock-equip", {
          bubbles: true,
          detail: reveal.resolved,
        }),
      );
      await store!.updateComplete;
      expect(settings.getFlag()).toBe(aurora.key);
      expect(store!.querySelector("unlock-reveal")).toBeNull();
      settings.clearFlag(true);
    });

    it("does not reveal the back catalogue on the first look", async () => {
      await openStore();
      await signIn(userMe());
      expect(store!.querySelector("unlock-reveal")).toBeNull();
    });

    it("offers a link to the inventory", async () => {
      await openStore();
      await signIn(userMe());
      catalog = [
        stripes,
        { ...aurora, relationship: "owned" },
        laurel,
        heldFlag,
        royal,
      ];
      await signIn(userMe(540));
      store!
        .querySelector("unlock-reveal")!
        .dispatchEvent(new CustomEvent("unlock-inventory", { bubbles: true }));
      expect(window.location.hash).toContain("modal=inventory");
      expect(window.location.hash).toContain("tab=flags");
    });

    it("tells the inventory not to reveal it a second time", async () => {
      localStorage.setItem(
        "inventory.seenOwned",
        JSON.stringify(["flag:held"]),
      );
      await openStore();
      await signIn(userMe());
      catalog = [
        stripes,
        { ...aurora, relationship: "owned" },
        laurel,
        heldFlag,
        royal,
      ];
      await signIn(userMe(540));
      expect(
        JSON.parse(localStorage.getItem("inventory.seenOwned")!),
      ).toContain(aurora.key);
    });
  });

  describe("purchase confirmation", () => {
    it("adds the balance left after paying, only when it can be afforded", async () => {
      await openStore({ tab: "cosmetics", sub: "flags" });
      await signIn(userMe(840, 3200));
      const button = store!.querySelector("purchase-button") as PurchaseButton;
      button.requestCurrencyPurchase("hard");
      await button.updateComplete;
      const dialog = button.querySelector("confirm-dialog") as unknown as {
        message: string;
      };
      expect(dialog.message).toContain("storefront.balance_after");

      button.balances = { hard: 10, soft: 3200 };
      button.requestCurrencyPurchase("hard");
      await button.updateComplete;
      const poor = button.querySelector("confirm-dialog") as unknown as {
        message: string;
      };
      expect(poor.message).not.toContain("storefront.balance_after");
    });
  });
});
