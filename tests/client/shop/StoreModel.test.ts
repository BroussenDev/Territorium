import { describe, expect, it } from "vitest";
import type { ResolvedCosmetic } from "../../../src/client/Cosmetics";
import {
  balanceAfter,
  bundleSavings,
  canTryOn,
  EMPTY_LOOK,
  featuredSelection,
  groupWithKey,
  itemPrice,
  lookWithItems,
  markSeenByInventory,
  newlyOwnedItems,
  ownedCosmeticKeys,
  searchGroups,
  setCompletion,
  setsToComplete,
  toggledWishlist,
  tryOnItems,
} from "../../../src/client/components/shop/StoreModel";

function item(
  type: ResolvedCosmetic["type"],
  name: string,
  extra: Record<string, unknown> = {},
  relationship: ResolvedCosmetic["relationship"] = "purchasable",
): ResolvedCosmetic {
  const effectType = type === "effect" ? "transportShipTrail" : undefined;
  return {
    type,
    cosmetic: {
      name,
      product: null,
      rarity: "common",
      priceHard: 100,
      priceSoft: 1000,
      ...(effectType ? { effectType } : {}),
      ...extra,
    } as never,
    colorPalette: null,
    relationship,
    key: `${type}:${name}`,
    ...(effectType ? { effectType } : {}),
  };
}

function bundle(
  name: string,
  priceHard: number,
  pieces: ResolvedCosmetic[],
  relationship: ResolvedCosmetic["relationship"] = "purchasable",
  extra: Record<string, unknown> = {},
): ResolvedCosmetic {
  return {
    type: "cosmeticPack",
    cosmetic: {
      name,
      displayName: name,
      description: "",
      priceHard,
      rarity: "epic",
      items: pieces.map((piece) => ({
        type: piece.type,
        name: piece.cosmetic!.name,
      })),
      ...extra,
    } as never,
    colorPalette: null,
    relationship,
    key: `cosmeticPack:${name}`,
    packItems: pieces,
  };
}

describe("itemPrice", () => {
  it("is empty for an item that is not for sale to this player", () => {
    expect(itemPrice(item("flag", "a", {}, "owned"), 0)).toEqual({});
    expect(itemPrice(item("flag", "a", {}, "blocked"), 0)).toEqual({});
  });

  it("gives both currencies and discounts only the emerald one", () => {
    const flag = item("flag", "a", { priceHard: 200, priceSoft: 2000 });
    expect(itemPrice(flag, 0)).toEqual({
      hard: 200,
      listHard: undefined,
      soft: 2000,
    });
    const discounted = itemPrice(flag, 10);
    expect(discounted.hard).toBe(180);
    expect(discounted.listHard).toBe(200);
    expect(discounted.soft).toBe(2000);
  });

  it("never discounts emerald packs and subscriptions", () => {
    const pack = item("pack", "p", { priceHard: 100 });
    expect(itemPrice(pack, 20).hard).toBe(100);
    expect(itemPrice(pack, 20).listHard).toBeUndefined();
  });
});

describe("bundleSavings", () => {
  const a = item("pattern", "a", { priceHard: 300 });
  const b = item("flag", "b", { priceHard: 150 });
  const c = item("crown", "c", { priceHard: 150 });

  it("computes the saving from the real prices of the pieces", () => {
    const savings = bundleSavings(bundle("set", 450, [a, b, c]), 0);
    expect(savings).toEqual({
      separately: 600,
      price: 450,
      saving: 150,
      percent: 25,
    });
  });

  it("claims nothing when the bundle is not cheaper", () => {
    expect(bundleSavings(bundle("set", 600, [a, b, c]), 0)).toBeNull();
    expect(bundleSavings(bundle("set", 700, [a, b, c]), 0)).toBeNull();
  });

  it("claims nothing when a piece cannot be priced in emeralds", () => {
    const medalOnly = item("crown", "m", {
      priceHard: undefined,
      priceSoft: 900,
    });
    expect(bundleSavings(bundle("set", 100, [a, b, medalOnly]), 0)).toBeNull();
    const free = item("flag", "f", {
      priceHard: undefined,
      priceSoft: undefined,
    });
    expect(bundleSavings(bundle("set", 100, [a, free]), 0)).toBeNull();
  });

  it("claims nothing when a piece is missing from the catalogue", () => {
    const pack = bundle("set", 100, [a, b, c]);
    pack.packItems = [a, b];
    expect(bundleSavings(pack, 0)).toBeNull();
  });

  it("applies the subscriber discount to both sides alike", () => {
    const savings = bundleSavings(bundle("set", 450, [a, b, c]), 10)!;
    expect(savings.separately).toBe(540);
    expect(savings.price).toBe(405);
    expect(savings.saving).toBe(135);
    expect(savings.percent).toBe(25);
  });

  it("is null for anything that is not a bundle", () => {
    expect(bundleSavings(a, 0)).toBeNull();
  });
});

describe("set completion", () => {
  const owned = item("pattern", "own", { priceHard: 100 }, "owned");
  const m1 = item("flag", "m1", { priceHard: 120 });
  const m2 = item("crown", "m2", { priceHard: 80 });
  const partial = bundle("part", 500, [owned, m1, m2], "blocked");

  it("lists the missing pieces and their listed prices", () => {
    const completion = setCompletion(partial, 0)!;
    expect(completion.owned).toBe(1);
    expect(completion.total).toBe(3);
    expect(completion.missing.map((p) => p.key)).toEqual([m1.key, m2.key]);
    expect(completion.missingPrice).toBe(200);
  });

  it("gives no total when a missing piece is not sold for emeralds", () => {
    const medalOnly = item("crown", "mm", {
      priceHard: undefined,
      priceSoft: 500,
    });
    const completion = setCompletion(
      bundle("p2", 500, [owned, m1, medalOnly], "blocked"),
      0,
    )!;
    expect(completion.missingPrice).toBeNull();
  });

  it("ignores untouched, finished and clan-only bundles", () => {
    expect(setCompletion(bundle("none", 100, [m1, m2]), 0)).toBeNull();
    expect(setCompletion(bundle("done", 100, [owned], "owned"), 0)).toBeNull();
    expect(
      setCompletion(
        bundle("clan", 100, [owned, m1], "blocked", { clanOnly: true }),
        0,
      ),
    ).toBeNull();
  });

  it("orders sets by how few pieces are missing", () => {
    const near = bundle("near", 300, [owned, owned, m1], "blocked");
    const far = bundle("far", 300, [owned, m1, m2], "blocked");
    expect(setsToComplete([far, near], 0).map((s) => s.pack.key)).toEqual([
      near.key,
      far.key,
    ]);
  });
});

describe("featuredSelection", () => {
  const skinA = item("pattern", "a", { rarity: "common" });
  const skinB = item("pattern", "b", { rarity: "legendary" });
  const flagA = item("flag", "fa", { rarity: "rare" });
  const flagB = item("flag", "fb", { rarity: "legendary" });
  const crownA = item("crown", "ca", { rarity: "epic" });
  const effectA = item("effect", "ea", { rarity: "uncommon" });
  const owned = item("flag", "owned", { rarity: "legendary" }, "owned");
  const free = item("flag", "free", { free: true }, "owned");
  const catalog = [skinA, skinB, flagA, flagB, crownA, effectA, owned, free];

  it("picks the rarest, newest item as the hero when no bundle is on sale", () => {
    const { hero } = featuredSelection(catalog, { discountPercent: 0 });
    expect(hero?.kind).toBe("item");
    // Two legendaries: the newer one (later in the catalogue) wins.
    expect(hero?.item.key).toBe(flagB.key);
  });

  it("prefers a bundle with the biggest honest saving", () => {
    const p1 = item("pattern", "p1", { priceHard: 300 });
    const p2 = item("flag", "p2", { priceHard: 300 });
    const small = bundle("small", 550, [p1, p2]);
    const big = bundle("big", 400, [p1, p2]);
    const noSaving = bundle("none", 700, [p1, p2]);
    const { hero } = featuredSelection([...catalog, small, noSaving, big], {
      discountPercent: 0,
    });
    expect(hero?.kind).toBe("bundle");
    expect(hero?.item.key).toBe(big.key);
    expect(hero?.kind === "bundle" ? hero.savings?.percent : null).toBe(33);
  });

  it("has no hero for an empty store", () => {
    expect(featuredSelection([], { discountPercent: 0 }).hero).toBeNull();
  });

  it("never offers what the player owns or cannot buy", () => {
    const { fresh, legendary } = featuredSelection(catalog, {
      discountPercent: 0,
    });
    const keys = [...fresh, ...legendary].flat().map((i) => i.key);
    expect(keys).not.toContain(owned.key);
    expect(keys).not.toContain(free.key);
  });

  it("interleaves the newest of each kind on the New shelf", () => {
    const { fresh } = featuredSelection(catalog, { discountPercent: 0 });
    // skins, flags, crowns, effects, then the second of each.
    expect(fresh.map((group) => group[0].key)).toEqual([
      skinB.key,
      flagB.key,
      crownA.key,
      effectA.key,
      skinA.key,
      flagA.key,
    ]);
  });

  it("lists legendary items without repeating the hero", () => {
    const { legendary, hero } = featuredSelection(catalog, {
      discountPercent: 0,
    });
    expect(hero?.item.key).toBe(flagB.key);
    expect(legendary.map((g) => g[0].key)).toEqual([skinB.key]);
  });

  it("collects the packs the player is completing", () => {
    const own = item("pattern", "o", {}, "owned");
    const partial = bundle("part", 300, [own, item("flag", "x")], "blocked");
    const { completing } = featuredSelection([...catalog, partial], {
      discountPercent: 0,
    });
    expect(completing.map((c) => c.pack.key)).toEqual([partial.key]);
  });

  it("shows only the hearted items that are still for sale", () => {
    const { wishlist } = featuredSelection(catalog, {
      discountPercent: 0,
      wishlist: new Set([flagA.key, owned.key, "gone:key"]),
    });
    expect(wishlist.map((g) => g[0].key)).toEqual([flagA.key]);
  });

  it("is deterministic", () => {
    const a = featuredSelection(catalog, { discountPercent: 0 });
    const b = featuredSelection([...catalog], { discountPercent: 0 });
    expect(a).toEqual(b);
  });

  it("groups colour variants of a skin on one card", () => {
    const red = { ...skinA, key: "pattern:a:red" };
    const blue = { ...skinA, key: "pattern:a:blue" };
    const { fresh } = featuredSelection([red, blue], { discountPercent: 0 });
    expect(fresh).toHaveLength(1);
    expect(fresh[0].map((i) => i.key)).toEqual([red.key, blue.key]);
  });
});

describe("search", () => {
  const groups = [
    [item("pattern", "ocean_stripes")],
    [item("flag", "aurora")],
    [item("crown", "golden_crown")],
  ];
  const nameOf = (i: ResolvedCosmetic) =>
    (i.cosmetic?.name ?? "").toUpperCase();

  it("matches the name or the catalogue name, ignoring case and underscores", () => {
    expect(searchGroups(groups, "ocean", nameOf)).toHaveLength(1);
    expect(searchGroups(groups, "GOLDEN CROWN", nameOf)).toHaveLength(1);
    expect(searchGroups(groups, "au", nameOf)).toHaveLength(1);
  });

  it("returns everything for an empty search and nothing for no match", () => {
    expect(searchGroups(groups, "  ", nameOf)).toHaveLength(3);
    expect(searchGroups(groups, "zzz", nameOf)).toEqual([]);
  });

  it("finds the group holding a key, for the deep link", () => {
    expect(groupWithKey(groups, "flag:aurora")).toBe(groups[1]);
    expect(groupWithKey(groups, "flag:nope")).toBeUndefined();
  });
});

describe("try it on", () => {
  const skin = item("pattern", "s");
  const otherSkin = item("pattern", "s2");
  const flag = item("flag", "f");
  const crown = item("crown", "c");
  const trailA = item("effect", "ta");
  const trailB = item("effect", "tb");

  it("swaps the item into its own slot and keeps the rest", () => {
    const look = {
      skin,
      flag,
      crown: null,
      effects: [trailA],
    };
    const next = lookWithItems(look, [otherSkin]);
    expect(next.skin).toBe(otherSkin);
    expect(next.flag).toBe(flag);
    expect(next.effects).toEqual([trailA]);
    // The worn look itself is not touched.
    expect(look.skin).toBe(skin);
  });

  it("replaces an effect of the same slot only", () => {
    const next = lookWithItems({ ...EMPTY_LOOK, effects: [trailA] }, [trailB]);
    expect(next.effects).toEqual([trailB]);
  });

  it("puts every piece of a bundle on", () => {
    const pack = bundle("b", 100, [skin, flag, crown]);
    expect(canTryOn(pack)).toBe(true);
    const next = lookWithItems(EMPTY_LOOK, tryOnItems(pack));
    expect([next.skin, next.flag, next.crown]).toEqual([skin, flag, crown]);
  });

  it("cannot try on subscriptions or emerald packs", () => {
    expect(canTryOn(item("pack", "p"))).toBe(false);
    expect(canTryOn(item("subscription", "s"))).toBe(false);
  });
});

describe("wishlist and reveal bookkeeping", () => {
  it("toggles a key without mutating the old set", () => {
    const empty = new Set<string>();
    const one = toggledWishlist(empty, "a");
    expect([...one]).toEqual(["a"]);
    expect(empty.size).toBe(0);
    expect(toggledWishlist(one, "a").size).toBe(0);
  });

  it("reveals only what was added since the last look", () => {
    const a = item("flag", "a", {}, "owned");
    const b = item("flag", "b", {}, "owned");
    const before = new Set(ownedCosmeticKeys([a]));
    expect(newlyOwnedItems(before, [a, b]).map((i) => i.key)).toEqual([b.key]);
  });

  it("reveals nothing on the first look at an account", () => {
    const a = item("flag", "a", {}, "owned");
    expect(newlyOwnedItems(null, [a])).toEqual([]);
  });

  it("does not report bundles or items that are not owned", () => {
    const a = item("flag", "a");
    const pack = bundle("b", 100, [a], "owned");
    expect(newlyOwnedItems(new Set(), [a, pack])).toEqual([]);
  });

  it("tells the inventory what the store already revealed", () => {
    const store = new Map<string, string>([
      ["inventory.seenOwned", JSON.stringify(["x"])],
    ]);
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    markSeenByInventory(["y"], storage);
    expect(JSON.parse(store.get("inventory.seenOwned")!)).toEqual(["x", "y"]);
    // A first inventory visit (no list yet) is left alone.
    store.delete("inventory.seenOwned");
    markSeenByInventory(["z"], storage);
    expect(store.has("inventory.seenOwned")).toBe(false);
  });

  it("shows the balance left after paying", () => {
    expect(balanceAfter(840, 300)).toBe(540);
    expect(balanceAfter(100, 300)).toBe(0);
  });
});
