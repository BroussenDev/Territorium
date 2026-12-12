import { html, nothing, TemplateResult } from "lit";
import { CosmeticPack } from "../../../core/CosmeticSchemas";
import { packDescription, ResolvedCosmetic } from "../../Cosmetics";
import { translateText } from "../../Utils";
import "../CapIcon";
import {
  cosmeticDisplayName,
  cosmeticRarity,
  cosmeticRarityLabel,
} from "../CosmeticPresentation";
import "../CosmeticPreview";
import "../PlutoniumIcon";
import "./CollectionProgress";
import "./RarityCard";
import { shopIcon } from "./ShopIcons";
import {
  canTryOn,
  FeaturedHero,
  FeaturedSelection,
  ItemPrice,
  itemPrice,
  Look,
  lookWithItems,
  SetCompletion,
  tryOnItems,
} from "./StoreModel";
import "./TerritoryPreview";

/**
 * The render side of the store's Featured tab and the pieces the other tabs
 * share (price line, "Try it" and heart buttons, collection panels). Pure
 * template functions: the store owns the state and passes it in `StoreView`.
 *
 * Nothing here sells anything by itself. A card opens the "Try it" dialog,
 * where the store's own purchase button (the same one every grid uses, with
 * its confirmation) is the only way to buy.
 */
const OWN_OF_KEY = "storefront.own_of";

export interface StoreView {
  /** Subscriber discount in whole percent (0 when none). */
  discount: number;
  look: Look;
  playerName: string;
  wishlist: ReadonlySet<string>;
  /** The colour variant picked on a shelf card, by group head key. */
  picked: Readonly<Record<string, string>>;
  /** Item key to highlight (the `item=` deep link). */
  highlightKey: string | null;
  onTry(item: ResolvedCosmetic): void;
  onToggleWish(key: string): void;
  onPick(head: ResolvedCosmetic, variant: ResolvedCosmetic): void;
  onOpenBundle(item: ResolvedCosmetic): void;
}

/** Both prices of an item, exactly as the buy button will charge them. */
export function priceLine(price: ItemPrice): TemplateResult | typeof nothing {
  if (price.hard === undefined && price.soft === undefined) return nothing;
  return html`<span
    data-price-line
    class="flex flex-wrap items-center gap-x-3 gap-y-1 font-display font-bold tabular-nums"
  >
    ${price.hard !== undefined
      ? html`<span
          data-price-hard=${price.hard}
          class="inline-flex items-center gap-1.5 text-white"
          aria-label=${`${price.hard.toLocaleString()} ${translateText("cosmetics.hard")}`}
        >
          <plutonium-icon .size=${18}></plutonium-icon>
          ${price.listHard !== undefined
            ? html`<s
                data-list-price
                class="text-xs font-semibold text-white/45"
                aria-label=${translateText("store.list_price", {
                  price: price.listHard.toLocaleString(),
                })}
                >${price.listHard.toLocaleString()}</s
              >`
            : nothing}
          ${price.hard.toLocaleString()}
        </span>`
      : nothing}
    ${price.soft !== undefined
      ? html`<span
          data-price-soft=${price.soft}
          class="inline-flex items-center gap-1.5 text-amber-100"
          aria-label=${`${price.soft.toLocaleString()} ${translateText("cosmetics.soft")}`}
        >
          <cap-icon .size=${18}></cap-icon>
          ${price.soft.toLocaleString()}
        </span>`
      : nothing}
  </span>`;
}

const TOOL_BUTTON =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 font-display text-sm font-bold text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light";

/** The heart toggle. Hearts stay on this device and never buy anything. */
export function heartButton(
  item: ResolvedCosmetic,
  view: StoreView,
): TemplateResult {
  const on = view.wishlist.has(item.key);
  const name = cosmeticDisplayName(item);
  return html`<button
    type="button"
    data-wish-toggle=${item.key}
    aria-pressed=${on ? "true" : "false"}
    aria-label=${translateText(
      on ? "storefront.wishlist_remove" : "storefront.wishlist_add",
      { name },
    )}
    title=${translateText(
      on ? "storefront.wishlist_remove" : "storefront.wishlist_add",
      { name },
    )}
    class="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light ${on
      ? "border-rose-300/60 bg-rose-400/15 text-rose-200"
      : "border-white/15 bg-white/[0.05] text-white/70 hover:bg-white/10 hover:text-white"}"
    @click=${(event: Event) => {
      event.stopPropagation();
      view.onToggleWish(item.key);
    }}
  >
    ${shopIcon("heart", on ? "size-5 fill-current" : "size-5")}
  </button>`;
}

/** "Try it" and the heart, shown under every sellable card. */
export function cardTools(
  item: ResolvedCosmetic,
  view: StoreView,
): TemplateResult {
  const wishable =
    item.relationship === "purchasable" && item.type !== "subscription";
  return html`<div data-card-tools class="flex items-stretch gap-1.5">
    ${canTryOn(item)
      ? html`<button
          type="button"
          data-try-it=${item.key}
          class="${TOOL_BUTTON} flex-1"
          @click=${(event: Event) => {
            event.stopPropagation();
            view.onTry(item);
          }}
        >
          ${shopIcon("eye", "size-5")}${translateText("shop.try_it")}
        </button>`
      : nothing}
    ${wishable && item.type !== "pack" ? heartButton(item, view) : nothing}
  </div>`;
}

/** One cosmetic as a shelf card: rarity styling, both prices, Try, heart. */
export function shelfCard(
  group: readonly ResolvedCosmetic[],
  view: StoreView,
  extraClass = "min-w-0",
): TemplateResult {
  const head = group[0];
  const active = group.find((i) => i.key === view.picked[head.key]) ?? head;
  const price = itemPrice(active, view.discount);
  const highlighted =
    view.highlightKey !== null &&
    group.some((item) => item.key === view.highlightKey);
  return html`<div
    data-shelf-card
    data-cosmetic-key=${head.key}
    data-cosmetic-group-keys=${group.map((i) => i.key).join(" ")}
    data-store-highlight=${highlighted ? "true" : nothing}
    class=${extraClass}
  >
    <rarity-card
      .hideNotOwned=${true}
      .resolved=${head}
      .variants=${group.length > 1 ? group : []}
      .activeVariantKey=${active.key}
      .onActivate=${() => view.onTry(active)}
      .onVariantActivate=${(variant: ResolvedCosmetic) =>
        view.onPick(head, variant)}
      .priceContent=${priceLine(price)}
      .actionContent=${cardTools(active, view)}
    ></rarity-card>
  </div>`;
}

/**
 * A shelf is one row. The row holds 2, 3, 4 or 5 cards depending on the width
 * (the same breakpoints as the grid below), so each card past the second only
 * shows from the breakpoint that has room for it; the others are display:none
 * (out of the tab order too), never a second row.
 */
const SHELF_ROW =
  "grid grid-cols-2 items-stretch gap-3 pb-2 pt-1 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5";
const SHELF_SLOT = [
  "",
  "",
  "hidden sm:block",
  "hidden lg:block",
  "hidden 2xl:block",
];
// Many cards, equal size, wrapping rows (used where every card matters: the
// missing pieces of a set).
const SHELF_GRID =
  "grid grid-cols-2 items-stretch gap-3 pb-2 pt-1 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5";

/** A shelf card in its slot: only the first row's worth is shown. */
function shelfSlots(cards: readonly TemplateResult[]): TemplateResult[] {
  return cards
    .slice(0, SHELF_SLOT.length)
    .map(
      (card, i) => html`<div class="min-w-0 ${SHELF_SLOT[i]}">${card}</div>`,
    );
}

/** A titled shelf: a wrapping grid (no sideways scrolling), capped to two rows. */
export function shelf(
  id: string,
  title: string,
  cards: readonly TemplateResult[],
  note?: TemplateResult,
): TemplateResult {
  return html`<section data-shelf=${id} aria-label=${title} class="min-w-0">
    <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2 px-1">
      <h3 class="font-display text-xl font-bold text-white">${title}</h3>
      ${note ?? nothing}
    </div>
    <div data-shelf-grid class=${SHELF_ROW}>${shelfSlots(cards)}</div>
  </section>`;
}

/** The pieces of a bundle as small tiles. */
function pieceTiles(pieces: readonly ResolvedCosmetic[], max = 6) {
  return html`<ul
    data-hero-pieces
    class="flex flex-wrap gap-2"
    aria-label=${translateText("storefront.hero_pieces", {
      count: pieces.length,
    })}
  >
    ${pieces.slice(0, max).map(
      (piece) =>
        html`<li
          class="size-14 overflow-hidden rounded-lg border border-white/12 bg-black/35 p-1"
          title=${cosmeticDisplayName(piece)}
        >
          <cosmetic-preview .resolved=${piece} size="card"></cosmetic-preview>
        </li>`,
    )}
  </ul>`;
}

function ownedOf(pieces: readonly ResolvedCosmetic[]): number {
  return pieces.filter((piece) => piece.relationship === "owned").length;
}

/** The big banner for the main offer: from the catalogue, never invented. */
export function heroBanner(
  hero: FeaturedHero,
  view: StoreView,
): TemplateResult {
  const item = hero.item;
  const isBundle = hero.kind === "bundle";
  const pieces = isBundle ? (item.packItems ?? []) : [];
  const price = itemPrice(item, view.discount);
  const rarity = cosmeticRarity(item);
  const name = cosmeticDisplayName(item);
  const lookWith = lookWithItems(view.look, tryOnItems(item));
  const savings = isBundle ? hero.savings : null;
  const highlighted = view.highlightKey === item.key;
  return html`<section
    data-store-hero=${hero.kind}
    data-cosmetic-key=${item.key}
    data-cosmetic-group-keys=${item.key}
    data-store-highlight=${highlighted ? "true" : nothing}
    data-rarity=${rarity}
    aria-label=${name}
    class="relative grid gap-5 overflow-hidden rounded-2xl border border-capital/40 bg-[radial-gradient(90%_120%_at_85%_10%,rgba(245,176,45,0.16),transparent_60%),linear-gradient(135deg,#0f2a21_0%,#0a1512_70%)] p-4 sm:p-6 md:grid-cols-[1.2fr_1fr]"
  >
    <div class="flex min-w-0 flex-col gap-3">
      <span
        data-hero-kicker
        class="inline-flex w-fit items-center gap-1.5 rounded-full border border-capital/50 bg-capital/10 px-3 py-1 font-display text-xs font-bold uppercase tracking-wider text-capital-light"
      >
        ${shopIcon(isBundle ? "bundles" : "gem", "size-4")}
        ${translateText(
          isBundle ? "storefront.hero_bundle" : "storefront.hero_rarest",
        )}
      </span>
      <h2
        class="break-words font-display text-3xl font-bold leading-tight text-white sm:text-4xl"
      >
        ${name}
      </h2>
      <p class="text-sm font-semibold" style="color: var(--rarity, #f5b02d)">
        ${cosmeticRarityLabel(item)}
      </p>
      ${isBundle
        ? html`<p class="max-w-xl text-sm text-white/75">
            ${packDescription(item.cosmetic as CosmeticPack)}
          </p>`
        : nothing}
      ${isBundle && pieces.length > 0 ? pieceTiles(pieces) : nothing}
      ${isBundle && pieces.length > 0
        ? html`<collection-progress
            compact
            countKey=${OWN_OF_KEY}
            .owned=${ownedOf(pieces)}
            .total=${pieces.length}
          ></collection-progress>`
        : nothing}
      <div class="flex flex-col gap-1">
        <span class="text-xs font-semibold text-white/55"
          >${translateText("storefront.price_label")}</span
        >
        <div class="text-lg">${priceLine(price)}</div>
        ${savings !== null
          ? html`<p data-hero-savings class="text-sm text-white/75">
              <s class="text-white/50"
                >${translateText("storefront.bundle_separately", {
                  price: savings.separately.toLocaleString(),
                })}</s
              >
              <span class="ml-2 font-bold text-emerald-300"
                >${translateText("storefront.bundle_save", {
                  saving: savings.saving.toLocaleString(),
                  percent: savings.percent,
                })}</span
              >
            </p>`
          : nothing}
      </div>
      <div class="flex flex-wrap gap-2 pt-1">
        ${canTryOn(item)
          ? html`<button
              type="button"
              data-hero-try
              class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-brand px-5 font-display text-sm font-bold text-white transition-colors hover:bg-brand-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light"
              @click=${() => view.onTry(item)}
            >
              ${shopIcon("eye", "size-5")}${translateText("shop.try_it")}
            </button>`
          : nothing}
        ${isBundle
          ? html`<button
              type="button"
              data-hero-inside
              class="${TOOL_BUTTON} px-5"
              @click=${() => view.onOpenBundle(item)}
            >
              ${translateText("storefront.hero_inside")}
            </button>`
          : nothing}
      </div>
    </div>
    <div class="min-w-0 md:pt-2">
      <territory-preview
        .skin=${lookWith.skin}
        .flag=${lookWith.flag}
        .crown=${lookWith.crown}
        .effects=${lookWith.effects}
        .playerName=${view.playerName}
        .previewing=${true}
        heading=${translateText("shop.try_you_with", { name })}
      ></territory-preview>
    </div>
  </section>`;
}

/**
 * A bundle the player has started: how far along they are and the missing
 * pieces with their own catalogue prices ("Complete the set").
 */
export function completionPanel(
  entry: SetCompletion,
  view: StoreView,
): TemplateResult {
  const name = cosmeticDisplayName(entry.pack);
  return html`<section
    data-set-completion=${entry.pack.key}
    data-cosmetic-key=${entry.pack.key}
    data-cosmetic-group-keys=${entry.pack.key}
    data-store-highlight=${view.highlightKey === entry.pack.key
      ? "true"
      : nothing}
    aria-label=${name}
    class="min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4"
  >
    <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h4 class="font-display text-lg font-bold text-white">${name}</h4>
        <p data-set-missing class="text-sm text-white/70">
          ${entry.missingPrice !== null
            ? translateText("storefront.complete_missing", {
                count: entry.missing.length,
                price: entry.missingPrice.toLocaleString(),
              })
            : translateText("storefront.complete_missing_count", {
                count: entry.missing.length,
              })}
        </p>
      </div>
      <collection-progress
        compact
        countKey=${OWN_OF_KEY}
        .owned=${entry.owned}
        .total=${entry.total}
      ></collection-progress>
    </div>
    <div class=${SHELF_GRID}>
      ${entry.missing.map((piece) => shelfCard([piece], view))}
    </div>
  </section>`;
}

/** The whole Featured tab. */
export function featuredTab(
  selection: FeaturedSelection,
  view: StoreView,
  extras: { wishlistGroups: readonly (readonly ResolvedCosmetic[])[] },
): TemplateResult {
  const { hero, fresh, legendary, completing } = selection;
  const empty =
    hero === null &&
    fresh.length === 0 &&
    legendary.length === 0 &&
    completing.length === 0;
  return html`<div data-store-featured class="flex flex-col gap-6 p-3 sm:p-5">
    ${hero !== null ? heroBanner(hero, view) : nothing}
    ${fresh.length > 0
      ? shelf(
          "new",
          translateText("storefront.new_shelf"),
          fresh.map((group) => shelfCard(group, view)),
        )
      : nothing}
    ${legendary.length > 0
      ? shelf(
          "legendary",
          translateText("storefront.legendary_shelf"),
          legendary.map((group) => shelfCard(group, view)),
        )
      : nothing}
    ${completing.length > 0
      ? html`<section data-shelf="completing" class="min-w-0">
          <h3 class="mb-2 px-1 font-display text-xl font-bold text-white">
            ${translateText("storefront.complete_title")}
          </h3>
          <div class="flex flex-col gap-3">
            ${completing.map((entry) => completionPanel(entry, view))}
          </div>
        </section>`
      : nothing}
    <section data-shelf="wishlist" class="min-w-0">
      <h3 class="mb-2 px-1 font-display text-xl font-bold text-white">
        ${translateText("storefront.wishlist_title")}
      </h3>
      ${extras.wishlistGroups.length > 0
        ? html`<div data-shelf-grid class=${SHELF_ROW}>
            ${shelfSlots(
              extras.wishlistGroups.map((group) => shelfCard(group, view)),
            )}
          </div>`
        : html`<p data-wishlist-empty class="px-1 text-sm text-white/60">
            ${translateText("storefront.wishlist_empty")}
          </p>`}
    </section>
    ${empty
      ? html`<p class="px-1 text-sm text-white/60">
          ${translateText("storefront.nothing_on_sale")}
        </p>`
      : nothing}
  </div>`;
}

/** Bundle details shown on the bundle cards of the Bundles tab. */
export function bundleExtras(
  pack: ResolvedCosmetic,
  view: StoreView,
  savings: {
    separately: number;
    saving: number;
    percent: number;
  } | null,
  completion: SetCompletion | null,
): TemplateResult {
  const total = (pack.cosmetic as CosmeticPack).items.length;
  const pieces = pack.packItems ?? [];
  const owned = completion?.owned ?? ownedOf(pieces);
  return html`<div data-bundle-extras class="flex flex-col gap-1.5 text-xs">
    <collection-progress
      compact
      countKey=${OWN_OF_KEY}
      .owned=${owned}
      .total=${total}
    ></collection-progress>
    ${savings !== null
      ? html`<p data-bundle-savings class="text-white/75">
          <s class="text-white/50"
            >${translateText("storefront.bundle_separately", {
              price: savings.separately.toLocaleString(),
            })}</s
          >
          <span class="block font-bold text-emerald-300"
            >${translateText("storefront.bundle_save", {
              saving: savings.saving.toLocaleString(),
              percent: savings.percent,
            })}</span
          >
        </p>`
      : nothing}
    ${completion !== null
      ? html`<p data-bundle-complete class="text-white/75">
          ${completion.missingPrice !== null
            ? translateText("storefront.complete_missing", {
                count: completion.missing.length,
                price: completion.missingPrice.toLocaleString(),
              })
            : translateText("storefront.complete_missing_count", {
                count: completion.missing.length,
              })}
        </p>`
      : nothing}
  </div>`;
}
