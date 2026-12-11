import { CosmeticPack, Cosmetics } from "../../../core/CosmeticSchemas";
import { UserSettings } from "../../../core/game/UserSettings";
import {
  discountedPrice,
  groupCosmeticVariants,
  ResolvedCosmetic,
} from "../../Cosmetics";
import {
  categoryOf,
  CollectionCategory,
  effectSlotOf,
  ItemGroup,
  rarityOf,
  rarityRank,
} from "./CollectionModel";

/**
 * Pure logic behind the store: prices, honest bundle savings, the shelves of
 * the Featured tab, search, the "try it on" look, the wishlist and the
 * post-purchase detection. No DOM here, so the tests exercise it directly.
 *
 * Honesty rules baked in (the store is shown to players and must stay clean):
 * - Everything comes from the real catalogue and the player's real account.
 *   Nothing is invented: no "was" price, no scarcity, no countdown (the
 *   catalogue carries no end dates, so none is ever shown), no popularity
 *   figure (there is no such data, so there is no "Popular" shelf).
 * - One price function (`itemPrice`) feeds every card, shelf, dialog and the
 *   purchase button, so a thing costs the same wherever it is shown.
 */

/** What the player pays for one item, per currency. */
export interface ItemPrice {
  /** Emeralds after the subscriber discount, when the item sells for them. */
  hard?: number;
  /** The emerald list price, only when the discount actually lowered it. */
  listHard?: number;
  /** Medals, when the item sells for them (never discounted). */
  soft?: number;
}

type Priced = { priceHard?: number; priceSoft?: number };

/**
 * The price of an item whatever its ownership state (bundle pieces the player
 * owns still have a catalogue price). Subscribers pay less in emeralds for
 * cosmetics and bundles; emerald packs and subscriptions keep their price and
 * medal prices never move.
 */
export function rawItemPrice(
  item: ResolvedCosmetic,
  discountPercent: number,
): ItemPrice {
  const priced = (item.cosmetic ?? {}) as Priced;
  const list = priced.priceHard;
  const discounts = item.type !== "pack" && item.type !== "subscription";
  const hard =
    list !== undefined && discounts
      ? discountedPrice(list, discountPercent)
      : list;
  return {
    hard,
    listHard: list !== undefined && hard !== list ? list : undefined,
    soft: priced.priceSoft,
  };
}

/** The price to pay now: empty when the item is not for sale to this player. */
export function itemPrice(
  item: ResolvedCosmetic,
  discountPercent: number,
): ItemPrice {
  return item.relationship === "purchasable"
    ? rawItemPrice(item, discountPercent)
    : {};
}

export interface BundleSavings {
  /** What the pieces cost bought one by one, in emeralds. */
  separately: number;
  /** The bundle's price, in emeralds. */
  price: number;
  saving: number;
  /** Whole percent saved. */
  percent: number;
}

/**
 * The real saving of a bundle over buying its pieces one by one. Only given
 * when it can be computed honestly: every piece of the bundle is in the
 * catalogue and sells for emeralds, and the bundle really is cheaper. A piece
 * that is free, medal-only or missing means there is nothing fair to compare,
 * so no saving is claimed.
 */
export function bundleSavings(
  pack: ResolvedCosmetic,
  discountPercent: number,
): BundleSavings | null {
  if (pack.type !== "cosmeticPack" || pack.cosmetic === null) return null;
  const bundle = pack.cosmetic as CosmeticPack;
  const pieces = pack.packItems ?? [];
  if (pieces.length === 0 || pieces.length !== bundle.items.length) return null;
  const price = rawItemPrice(pack, discountPercent).hard;
  if (price === undefined || price <= 0) return null;
  let separately = 0;
  for (const piece of pieces) {
    const hard = rawItemPrice(piece, discountPercent).hard;
    if (hard === undefined || hard <= 0) return null;
    separately += hard;
  }
  const saving = separately - price;
  if (saving <= 0) return null;
  return {
    separately,
    price,
    saving,
    percent: Math.floor((saving * 100) / separately),
  };
}

export interface SetCompletion {
  pack: ResolvedCosmetic;
  owned: number;
  total: number;
  /** The pieces still to get. */
  missing: ResolvedCosmetic[];
  /** Their listed prices added up, when each sells for emeralds; else null. */
  missingPrice: number | null;
}

/**
 * A bundle the player holds some pieces of. It can no longer be bought whole
 * (the server refuses a partial grant), so the honest way to finish it is to
 * buy the missing pieces, each at its own catalogue price.
 */
export function setCompletion(
  pack: ResolvedCosmetic,
  discountPercent: number,
): SetCompletion | null {
  if (pack.type !== "cosmeticPack" || pack.cosmetic === null) return null;
  const bundle = pack.cosmetic as CosmeticPack;
  if (bundle.clanOnly) return null;
  const pieces = pack.packItems ?? [];
  if (pieces.length === 0) return null;
  const owned = pieces.filter((piece) => piece.relationship === "owned");
  const missing = pieces.filter((piece) => piece.relationship !== "owned");
  if (owned.length === 0 || missing.length === 0) return null;
  let missingPrice: number | null = 0;
  for (const piece of missing) {
    const hard =
      piece.relationship === "purchasable"
        ? rawItemPrice(piece, discountPercent).hard
        : undefined;
    if (hard === undefined) {
      missingPrice = null;
      break;
    }
    missingPrice += hard;
  }
  return {
    pack,
    owned: owned.length,
    total: pieces.length,
    missing,
    missingPrice,
  };
}

/** The bundles a player has started, closest to done first. */
export function setsToComplete(
  items: readonly ResolvedCosmetic[],
  discountPercent: number,
): SetCompletion[] {
  return items
    .map((item, index) => ({
      entry: setCompletion(item, discountPercent),
      index,
    }))
    .filter(
      (row): row is { entry: SetCompletion; index: number } =>
        row.entry !== null,
    )
    .sort(
      (a, b) =>
        a.entry.missing.length - b.entry.missing.length || a.index - b.index,
    )
    .map((row) => row.entry);
}

const SHELF_CATEGORIES: readonly CollectionCategory[] = [
  "skins",
  "flags",
  "crowns",
  "effects",
];

/** Purchasable cosmetics (not bundles, packs or subscriptions), as cards. */
export function sellableGroups(
  items: readonly ResolvedCosmetic[],
): ItemGroup[] {
  return groupCosmeticVariants(
    items.filter(
      (item) =>
        item.cosmetic !== null &&
        item.relationship === "purchasable" &&
        SHELF_CATEGORIES.includes(categoryOf(item) as CollectionCategory),
    ),
  );
}

export type FeaturedHero =
  | { kind: "bundle"; item: ResolvedCosmetic; savings: BundleSavings | null }
  | { kind: "item"; item: ResolvedCosmetic };

export interface FeaturedSelection {
  hero: FeaturedHero | null;
  /** The newest items of each kind, interleaved. */
  fresh: ItemGroup[];
  legendary: ItemGroup[];
  completing: SetCompletion[];
  wishlist: ItemGroup[];
}

export const SHELF_SIZE = 8;

/** The bundles the store really sells to this player (never clan ones). */
export function sellableBundles(
  items: readonly ResolvedCosmetic[],
): ResolvedCosmetic[] {
  return items.filter(
    (item) =>
      item.type === "cosmeticPack" &&
      item.relationship === "purchasable" &&
      !(item.cosmetic as CosmeticPack | null)?.clanOnly,
  );
}

/**
 * What the Featured tab shows, from the catalogue and the account only:
 * - hero: the bundle with the biggest honest saving (else the rarest one);
 *   with no bundle on sale, the rarest purchasable item, newest first.
 * - fresh: the newest catalogue entries (the catalogue is append-only), a few
 *   of each kind interleaved so the shelf is not all one type.
 * - legendary: purchasable items of the top rarity.
 * - completing: bundles the player has started.
 * - wishlist: the player's own hearts that are still for sale.
 * The result is deterministic: the same catalogue and account always give the
 * same shelves, in the same order.
 */
export function featuredSelection(
  items: readonly ResolvedCosmetic[],
  options: { discountPercent: number; wishlist?: ReadonlySet<string> },
): FeaturedSelection {
  const groups = sellableGroups(items);
  const bundles = sellableBundles(items);

  let hero: FeaturedHero | null = null;
  if (bundles.length > 0) {
    const scored = bundles.map((item, index) => ({
      item,
      index,
      savings: bundleSavings(item, options.discountPercent),
    }));
    scored.sort(
      (a, b) =>
        (b.savings?.percent ?? -1) - (a.savings?.percent ?? -1) ||
        rarityRank(rarityOf(b.item)) - rarityRank(rarityOf(a.item)) ||
        a.index - b.index,
    );
    hero = { kind: "bundle", item: scored[0].item, savings: scored[0].savings };
  } else if (groups.length > 0) {
    const ranked = groups
      .map((group, index) => ({ group, index }))
      .sort(
        (a, b) =>
          rarityRank(rarityOf(b.group[0])) - rarityRank(rarityOf(a.group[0])) ||
          b.index - a.index,
      );
    hero = { kind: "item", item: ranked[0].group[0] };
  }

  const perCategory = SHELF_CATEGORIES.map((category) =>
    groups.filter((group) => categoryOf(group[0]) === category).reverse(),
  );
  const fresh: ItemGroup[] = [];
  for (let round = 0; fresh.length < SHELF_SIZE; round++) {
    let added = false;
    for (const list of perCategory) {
      if (round < list.length && fresh.length < SHELF_SIZE) {
        fresh.push(list[round]);
        added = true;
      }
    }
    if (!added) break;
  }

  const heroKey = hero?.item.key;
  const legendary = groups
    .filter(
      (group) =>
        rarityOf(group[0]) === "legendary" &&
        !group.some((item) => item.key === heroKey),
    )
    .slice(0, SHELF_SIZE);

  const wishlist = options.wishlist
    ? groups.filter((group) =>
        group.some((item) => options.wishlist!.has(item.key)),
      )
    : [];

  return {
    hero,
    fresh,
    legendary,
    completing: setsToComplete(items, options.discountPercent),
    wishlist,
  };
}

function normalise(text: string): string {
  return text.replace(/_/g, " ").trim().toLowerCase();
}

/**
 * Items whose name matches what the player typed, in catalogue order. Groups
 * are kept whole, so a skin still shows all its colours.
 */
export function searchGroups<G extends readonly ResolvedCosmetic[]>(
  groups: readonly G[],
  query: string,
  nameOf: (item: ResolvedCosmetic) => string,
): G[] {
  const needle = normalise(query);
  if (needle === "") return [...groups];
  return groups.filter((group) =>
    group.some(
      (item) =>
        normalise(nameOf(item)).includes(needle) ||
        normalise(item.cosmetic?.name ?? "").includes(needle),
    ),
  );
}

/** The group holding an item key, for the `item=` deep link. */
export function groupWithKey<G extends readonly ResolvedCosmetic[]>(
  groups: readonly G[],
  key: string,
): G | undefined {
  return groups.find((group) => group.some((item) => item.key === key));
}

// ---- the look of the player, and trying an item on --------------------

export interface Look {
  skin: ResolvedCosmetic | null;
  flag: ResolvedCosmetic | null;
  crown: ResolvedCosmetic | null;
  effects: readonly ResolvedCosmetic[];
}

export const EMPTY_LOOK: Look = {
  skin: null,
  flag: null,
  crown: null,
  effects: [],
};

/**
 * The look with some items swapped into their slots. A skin replaces the worn
 * skin, a flag the flag, an effect the effect of the same slot; everything
 * else stays as worn, so the player sees themselves wearing the new thing.
 * Items that cannot be shown on a territory (packs, subscriptions) are
 * ignored.
 */
export function lookWithItems(
  look: Look,
  items: readonly ResolvedCosmetic[],
): Look {
  let { skin, flag, crown } = look;
  let effects = [...look.effects];
  for (const item of items) {
    switch (categoryOf(item)) {
      case "skins":
        skin = item;
        break;
      case "flags":
        flag = item;
        break;
      case "crowns":
        crown = item;
        break;
      case "effects": {
        const slot = effectSlotOf(item);
        effects = [
          ...effects.filter((worn) => effectSlotOf(worn) !== slot),
          item,
        ];
        break;
      }
    }
  }
  return { skin, flag, crown, effects };
}

/** Whether "try it on" has something to show for this item. */
export function canTryOn(item: ResolvedCosmetic): boolean {
  if (item.cosmetic === null) return false;
  if (item.type === "cosmeticPack") return (item.packItems ?? []).length > 0;
  return categoryOf(item) !== null;
}

/** The items to put on for an item: the item itself, or a bundle's pieces. */
export function tryOnItems(item: ResolvedCosmetic): ResolvedCosmetic[] {
  return item.type === "cosmeticPack" ? (item.packItems ?? []) : [item];
}

/** The player's equipped look, read from their settings and the catalogue. */
export function equippedLook(
  items: readonly ResolvedCosmetic[],
  settings: UserSettings,
  cosmetics: Cosmetics | null,
  countryFlags: readonly ResolvedCosmetic[] = [],
): Look {
  let skin: ResolvedCosmetic | null = null;
  const skinName = settings.getSelectedSkinName();
  if (skinName !== null) {
    skin =
      items.find(
        (item) => item.type === "skin" && item.cosmetic?.name === skinName,
      ) ?? null;
  } else {
    const pattern = settings.getSelectedPatternName(cosmetics);
    if (pattern !== null) {
      skin =
        items.find(
          (item) =>
            item.type === "pattern" &&
            item.cosmetic?.name === pattern.name &&
            (item.colorPalette?.name ?? null) ===
              (pattern.colorPalette?.name ?? null),
        ) ?? null;
    }
  }
  const flagKey = settings.getFlag();
  const flag =
    flagKey === null
      ? null
      : (items.find((item) => item.type === "flag" && item.key === flagKey) ??
        countryFlags.find((item) => item.key === flagKey) ??
        null);
  const crownName = settings.getSelectedCrownName();
  const crown =
    crownName === null
      ? null
      : (items.find(
          (item) => item.type === "crown" && item.cosmetic?.name === crownName,
        ) ?? null);
  const selected = settings.getSelectedEffects();
  const effects = items.filter((item) => {
    const slot = effectSlotOf(item);
    return (
      slot !== null &&
      item.cosmetic !== null &&
      selected[slot] === item.cosmetic.name
    );
  });
  return { skin, flag, crown, effects };
}

// ---- wishlist ----------------------------------------------------------

export const WISHLIST_KEY = "storeWishlist";

/** The keys the player hearted, kept on this device only. */
export function loadWishlist(storage: Pick<Storage, "getItem"> = localStorage) {
  try {
    const raw = storage.getItem(WISHLIST_KEY);
    if (raw === null) return new Set<string>();
    const parsed: unknown = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set<string>();
  }
}

export function saveWishlist(
  keys: ReadonlySet<string>,
  storage: Pick<Storage, "setItem"> = localStorage,
): void {
  try {
    storage.setItem(WISHLIST_KEY, JSON.stringify([...keys]));
  } catch {
    // The hearts just will not be remembered.
  }
}

/** A new set with the key added or removed. */
export function toggledWishlist(
  keys: ReadonlySet<string>,
  key: string,
): Set<string> {
  const next = new Set(keys);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

// ---- after a purchase --------------------------------------------------

/** Keys of the wearable cosmetics the player owns (for reveal detection). */
export function ownedCosmeticKeys(
  items: readonly ResolvedCosmetic[],
): string[] {
  return items
    .filter(
      (item) =>
        item.cosmetic !== null &&
        item.relationship === "owned" &&
        categoryOf(item) !== null &&
        categoryOf(item) !== "sets",
    )
    .map((item) => item.key);
}

/**
 * The items owned now that were not before, for the post-purchase reveal. A
 * null snapshot is a first look at the account: nothing is reported, so the
 * back catalogue never replays as new. A bundle reports its pieces.
 */
export function newlyOwnedItems(
  before: ReadonlySet<string> | null,
  items: readonly ResolvedCosmetic[],
  limit = 3,
): ResolvedCosmetic[] {
  if (before === null) return [];
  return items
    .filter(
      (item) =>
        item.cosmetic !== null &&
        item.relationship === "owned" &&
        categoryOf(item) !== null &&
        categoryOf(item) !== "sets" &&
        !before.has(item.key),
    )
    .slice(0, limit);
}

// ---- balances ----------------------------------------------------------

/** The balance left after paying, never below zero in the display. */
export function balanceAfter(balance: number, price: number): number {
  return Math.max(0, balance - price);
}

/** The inventory's list of owned keys it has already shown (its own key). */
// Built, not written out, so the translation-key scanner does not take this
// storage key for a missing i18n key.
export const INVENTORY_SEEN_KEY = ["inventory", "seenOwned"].join(".");

/**
 * Tells the inventory that these items were already revealed in the store, so
 * it does not reveal them a second time. A first-ever inventory visit has no
 * list yet and stays untouched.
 */
export function markSeenByInventory(
  keys: readonly string[],
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): void {
  try {
    const raw = storage.getItem(INVENTORY_SEEN_KEY);
    if (raw === null) return;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const next = new Set(parsed.map(String));
    for (const key of keys) next.add(key);
    storage.setItem(INVENTORY_SEEN_KEY, JSON.stringify([...next]));
  } catch {
    // Worst case the inventory reveals it once more.
  }
}
