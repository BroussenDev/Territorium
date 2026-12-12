import { UserMeResponse } from "../../../core/ApiSchemas";
import {
  CosmeticPack,
  Effect,
  isNukeExplosionEffect,
} from "../../../core/CosmeticSchemas";
import {
  groupCosmeticVariants,
  ownedPackItems,
  ResolvedCosmetic,
} from "../../Cosmetics";

/**
 * Pure logic behind the inventory's collection: which category an item
 * belongs to, filtering / sorting / searching, the "N / M collected" maths and
 * the store deep links. No DOM and no translation lookups here (names are
 * passed in), so the store can reuse it and the tests exercise it directly.
 */

export type CollectionCategory =
  | "skins"
  | "flags"
  | "crowns"
  | "effects"
  | "sets";

export const COLLECTION_CATEGORIES: readonly CollectionCategory[] = [
  "skins",
  "flags",
  "crowns",
  "effects",
  "sets",
];

/** One card: an item and, for skins, its colour variants. */
export type ItemGroup = readonly ResolvedCosmetic[];

export function categoryOf(item: ResolvedCosmetic): CollectionCategory | null {
  switch (item.type) {
    case "pattern":
    case "skin":
      return "skins";
    case "flag":
      return "flags";
    case "crown":
      return "crowns";
    case "effect":
      return "effects";
    case "cosmeticPack":
      return "sets";
    default:
      return null;
  }
}

export const RARITY_ORDER = [
  "common",
  "uncommon",
  "rare",
  "epic",
  "legendary",
] as const;

/** 0 (common) to 4 (legendary); unknown rarities rank as common. */
export function rarityRank(rarity: string | undefined): number {
  const index = RARITY_ORDER.indexOf(
    (rarity ?? "common") as (typeof RARITY_ORDER)[number],
  );
  return index < 0 ? 0 : index;
}

export function rarityOf(item: ResolvedCosmetic): string {
  return item.cosmetic?.rarity ?? "common";
}

/** Real catalogue items of one category (never the "default" placeholder). */
export function catalogItems(
  items: readonly ResolvedCosmetic[],
  category: CollectionCategory,
): ResolvedCosmetic[] {
  return items.filter(
    (item) => item.cosmetic !== null && categoryOf(item) === category,
  );
}

/** Skins collapse their colour variants into one card; the rest are single. */
export function toGroups(items: readonly ResolvedCosmetic[]): ItemGroup[] {
  return groupCosmeticVariants([...items]);
}

export function ownedGroups(
  items: readonly ResolvedCosmetic[],
  category: CollectionCategory,
): ItemGroup[] {
  return toGroups(
    catalogItems(items, category).filter(
      (item) => item.relationship === "owned",
    ),
  );
}

export type CollectionSort = "recent" | "rarity" | "name";
export const COLLECTION_SORTS: readonly CollectionSort[] = [
  "recent",
  "rarity",
  "name",
];

export interface CollectionQuery {
  search: string;
  rarities: ReadonlySet<string>;
  equippedOnly: boolean;
  sort: CollectionSort;
}

export const DEFAULT_QUERY: CollectionQuery = {
  search: "",
  rarities: new Set(),
  equippedOnly: false,
  sort: "recent",
};

export interface QueryContext {
  isEquipped: (group: ItemGroup) => boolean;
  nameOf: (item: ResolvedCosmetic) => string;
  /**
   * When the player obtained the group (ms since epoch), or null when unknown
   * (a free or clan item, or a server that sends no dates). The "recent" sort
   * puts the newest first and falls back to catalogue order for the rest.
   */
  obtainedAt?: (group: ItemGroup) => number | null;
}

/** An item obtained this recently shows a "New" badge. */
export const NEW_ITEM_DAYS = 7;

/** Whether an acquisition date is recent enough for the "New" badge. */
export function isNewlyObtained(
  obtainedAt: number | null | undefined,
  now: number = Date.now(),
): boolean {
  return (
    typeof obtainedAt === "number" &&
    obtainedAt <= now &&
    now - obtainedAt < NEW_ITEM_DAYS * 24 * 60 * 60 * 1000
  );
}

/** The date a group was obtained: the earliest among its owned variants. */
export function groupObtainedAt(
  group: ItemGroup,
  flareDates: Readonly<Record<string, number>> | undefined,
): number | null {
  if (flareDates === undefined) return null;
  let found: number | null = null;
  for (const item of group) {
    const at = flareDates[item.key];
    if (typeof at === "number" && (found === null || at < found)) found = at;
  }
  return found;
}

function normalise(text: string): string {
  return text.replace(/_/g, " ").trim().toLowerCase();
}

/**
 * Applies search, rarity filter, "equipped only" and the sort order. The input
 * order is the catalogue order: "recent" shows what the player obtained last
 * first (the catalogue's newest entries first for items with no date),
 * "rarity" the rarest first, "name" A to Z. Ties keep catalogue order, so the
 * result is stable.
 */
export function queryGroups(
  groups: readonly ItemGroup[],
  query: CollectionQuery,
  context: QueryContext,
): ItemGroup[] {
  const needle = normalise(query.search);
  const indexed = groups
    .map((group, index) => ({
      group,
      index,
      at: context.obtainedAt?.(group) ?? null,
    }))
    .filter(({ group }) => {
      const head = group[0];
      if (query.rarities.size > 0 && !query.rarities.has(rarityOf(head))) {
        return false;
      }
      if (query.equippedOnly && !context.isEquipped(group)) return false;
      if (needle === "") return true;
      return (
        normalise(context.nameOf(head)).includes(needle) ||
        normalise(head.cosmetic?.name ?? "").includes(needle)
      );
    });
  indexed.sort((a, b) => {
    if (query.sort === "recent") {
      // Newest acquisition first; items with no date come after the dated
      // ones, newest catalogue entry first.
      if (a.at !== null && b.at !== null && a.at !== b.at) return b.at - a.at;
      if (a.at !== null && b.at === null) return -1;
      if (a.at === null && b.at !== null) return 1;
      return b.index - a.index;
    }
    if (query.sort === "rarity") {
      return (
        rarityRank(rarityOf(b.group[0])) - rarityRank(rarityOf(a.group[0])) ||
        a.index - b.index
      );
    }
    return (
      context
        .nameOf(a.group[0])
        .localeCompare(context.nameOf(b.group[0]), undefined, {
          sensitivity: "base",
        }) || a.index - b.index
    );
  });
  return indexed.map(({ group }) => group);
}

export interface Progress {
  owned: number;
  total: number;
  /** Whole percent, 0 to 100. */
  percent: number;
  complete: boolean;
}

export function computeProgress(owned: number, total: number): Progress {
  const safeTotal = Math.max(0, Math.floor(total));
  const safeOwned = Math.min(Math.max(0, Math.floor(owned)), safeTotal);
  return {
    owned: safeOwned,
    total: safeTotal,
    percent: safeTotal === 0 ? 0 : Math.floor((safeOwned * 100) / safeTotal),
    complete: safeTotal > 0 && safeOwned === safeTotal,
  };
}

export interface CategoryProgress {
  progress: Progress;
  /** Items the player does not own and the store really sells. */
  missing: ItemGroup[];
}

/**
 * How much of a category is collected. Only real, obtainable catalogue items
 * count: owned ones, plus unowned ones that are on sale. Items that are
 * blocked (retired, clan-only, not sold) are left out of both numbers so the
 * total is never inflated by something the player could not get.
 */
export function categoryProgress(
  items: readonly ResolvedCosmetic[],
  category: CollectionCategory,
): CategoryProgress {
  const groups = toGroups(catalogItems(items, category));
  const owned = groups.filter((group) =>
    group.some((item) => item.relationship === "owned"),
  );
  const missing = groups.filter(
    (group) =>
      !group.some((item) => item.relationship === "owned") &&
      group.some((item) => item.relationship === "purchasable"),
  );
  return {
    progress: computeProgress(owned.length, owned.length + missing.length),
    missing,
  };
}

export interface SetProgress {
  pack: ResolvedCosmetic;
  progress: Progress;
  missing: ResolvedCosmetic[];
}

/**
 * The sets (cosmetic packs) the player holds at least one piece of, with how
 * many pieces they own. A complete set is listed too, so the tab can show it
 * as finished. Sets sold only to clans are never counted.
 */
export function setProgress(
  items: readonly ResolvedCosmetic[],
  userMe: UserMeResponse | false,
): SetProgress[] {
  const result: SetProgress[] = [];
  for (const item of items) {
    if (item.type !== "cosmeticPack" || item.cosmetic === null) continue;
    const pack = item.cosmetic as CosmeticPack;
    if (pack.clanOnly || pack.items.length === 0) continue;
    const owned = ownedPackItems(pack, userMe).length;
    if (owned === 0) continue;
    result.push({
      pack: item,
      progress: computeProgress(owned, pack.items.length),
      missing: (item.packItems ?? []).filter(
        (piece) => piece.relationship !== "owned",
      ),
    });
  }
  return result;
}

/** The slot an effect is equipped in: a bomb type for explosions, else its type. */
export function effectSlotOf(item: ResolvedCosmetic): string | null {
  if (item.type !== "effect" || item.cosmetic === null) return null;
  const effect = item.cosmetic as Effect;
  if (isNukeExplosionEffect(effect)) return effect.attributes.nukeType;
  return item.effectType ?? null;
}

/**
 * Where to send a player who wants a missing item: the store tab that sells
 * it, as a router hash (`modal=store&tab=...`). `item` carries the resolved
 * key so the store can scroll to it; a store that ignores it still lands on
 * the right tab. The price is shown by the store, never here.
 */
export function storeHashFor(item: ResolvedCosmetic): string {
  const params = new URLSearchParams({ modal: "store" });
  switch (categoryOf(item)) {
    case "skins":
      params.set("tab", "cosmetics");
      params.set("sub", "patterns");
      break;
    case "flags":
      params.set("tab", "cosmetics");
      params.set("sub", "flags");
      break;
    case "crowns":
      params.set("tab", "cosmetics");
      params.set("sub", "crowns");
      break;
    case "effects":
      params.set("tab", "effects");
      break;
    case "sets":
      params.set("tab", "bundles");
      break;
    default:
      params.set("tab", "cosmetics");
  }
  params.set("item", item.key);
  return params.toString();
}

/**
 * A few real catalogue items to show an empty collection what it could hold:
 * the rarest purchasable item of each category in turn (skins, flags, crowns),
 * so the three are not all the same kind. No randomness: the same player
 * always sees the same items.
 */
export function featuredItems(
  items: readonly ResolvedCosmetic[],
  count = 3,
): ResolvedCosmetic[] {
  const best = (["skins", "flags", "crowns"] as const).flatMap((category) => {
    const candidates = items
      .map((item, index) => ({ item, index }))
      .filter(
        ({ item }) =>
          item.cosmetic !== null &&
          item.relationship === "purchasable" &&
          categoryOf(item) === category,
      )
      .sort(
        (a, b) =>
          rarityRank(rarityOf(b.item)) - rarityRank(rarityOf(a.item)) ||
          a.index - b.index,
      );
    return candidates.length > 0 ? [candidates[0].item] : [];
  });
  return best.slice(0, count);
}

/**
 * Keys the player owns now that they had not seen at their last visit.
 * `previouslySeen === null` means a first visit: nothing is reported, so the
 * whole back catalogue never replays as "new".
 */
export function newlyOwned(
  previouslySeen: readonly string[] | null,
  ownedKeys: readonly string[],
): string[] {
  if (previouslySeen === null) return [];
  const seen = new Set(previouslySeen);
  return ownedKeys.filter((key) => !seen.has(key));
}
