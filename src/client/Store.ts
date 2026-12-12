import type { PropertyValues, TemplateResult } from "lit";
import { html, nothing, svg } from "lit";
import { customElement, state } from "lit/decorators.js";
import { isGrantedSubscription, UserMeResponse } from "../core/ApiSchemas";
import {
  CosmeticPack,
  Cosmetics,
  Pack,
  Product,
  Subscription,
} from "../core/CosmeticSchemas";
import { UserSettings } from "../core/game/UserSettings";
import { reduceMotionEnabled } from "./Accessibility";
import { packMoneyPrice } from "./CheckoutPrice";
import { BaseModal } from "./components/BaseModal";
import "./components/CapIcon";
import "./components/CosmeticCard";
import { cosmeticSelectionLabel } from "./components/CosmeticPresentation";
import { isPreviewableCosmetic } from "./components/CosmeticPreviewBubble";
import "./components/CosmeticPreviewModal";
import "./components/CurrencyDisplay";
import "./components/CustomCurrencyCard";
import "./components/EffectsGrid";
import type { EffectsGrid } from "./components/EffectsGrid";
import type { InlineCheckout } from "./components/InlineCheckout";
import "./components/NotLoggedInWarning";
import "./components/PackContentsDialog";
import "./components/PlutoniumIcon";
import { ProgressiveList } from "./components/ProgressiveList";
import "./components/PurchaseButton";
import { alignPurchaseRows } from "./components/PurchaseButton";
import {
  categoryOf,
  CollectionCategory,
} from "./components/shop/CollectionModel";
import { shopIcon, ShopIconId } from "./components/shop/ShopIcons";
import {
  bundleExtras,
  cardTools,
  completionPanel,
  featuredTab,
  StoreView,
} from "./components/shop/StoreFeatured";
import {
  bundleSavings,
  equippedLook,
  featuredSelection,
  itemPrice,
  loadWishlist,
  Look,
  markSeenByInventory,
  newlyOwnedItems,
  ownedCosmeticKeys,
  saveWishlist,
  searchGroups,
  sellableGroups,
  setCompletion,
  setsToComplete,
  toggledWishlist,
} from "./components/shop/StoreModel";
import "./components/shop/SupportCreatorButton";
import "./components/shop/TryOnDialog";
import "./components/shop/UnlockReveal";
import "./components/SteamEditionCard";
import "./components/StoreEditions";
import "./components/SupportCreatorDialog";
import "./components/TribesPanel";
import { modalHeader } from "./components/ui/ModalHeader";
import {
  equipCosmetic,
  fetchCosmetics,
  findPackItem,
  groupCosmeticVariants,
  openGameHistory,
  ownedPackItems,
  purchaseCosmetic,
  resolveCosmetics,
  ResolvedCosmetic,
  shopDiscountPercent,
} from "./Cosmetics";
import { isDesktopShell } from "./DesktopShell";
import {
  priceStringToCents,
  reportPendingSteamAuthorizations,
} from "./Payments";
import {
  savedStoreSort,
  saveStoreSort,
  sortStoreGroups,
  STORE_SORTS,
  StoreSort,
} from "./StoreSort";
import { uiIcon } from "./ui/UiIcons";
import { translateText } from "./Utils";

type StoreTab =
  | "featured"
  | "cosmetics"
  | "bundles"
  | "effects"
  | "packs"
  | "subscriptions"
  | "editions"
  | "tribes";

const COSMETICS_SUB_TABS = ["patterns", "flags", "crowns"] as const;
type CosmeticsSubTab = (typeof COSMETICS_SUB_TABS)[number];

interface StoreBrowserOptions {
  emptyTranslationKey: string;
  userHasSubscription?: boolean;
  trailingContent?: TemplateResult;
  gridClass?: string;
  cardClass?: string;
  emptyClass?: string;
}

const STORE_STYLE_ID = "store-modal-styles";
if (
  typeof document !== "undefined" &&
  !document.getElementById(STORE_STYLE_ID)
) {
  const style = document.createElement("style");
  style.id = STORE_STYLE_ID;
  // The card an `item=` deep link points at: a gold ring that settles once
  // (two slow pulses, far below 3 Hz). Reduced motion keeps the ring only.
  style.textContent = `
    @keyframes store-highlight-pulse {
      0% { outline-offset: 2px; }
      50% { outline-offset: 8px; }
      100% { outline-offset: 4px; }
    }
    [data-store-highlight="true"] {
      outline: 3px solid var(--color-capital-light, #f7c85a);
      outline-offset: 4px;
      border-radius: 0.9rem;
      animation: store-highlight-pulse 1.4s ease-out 2;
    }
    body[data-reduce-motion] [data-store-highlight="true"] { animation: none; }
    body[data-high-contrast] [data-store-highlight="true"] { outline-color: #fff; }
    body[data-high-contrast] [data-store-hero] {
      background: #0a1512;
      border: 2px solid #f4f7f5;
    }
    body[data-high-contrast] [data-store-nav] button[aria-selected="true"] {
      border-color: #6ee7b7;
      outline: 2px solid #6ee7b7;
    }
  `;
  document.head.appendChild(style);
}

/** The small round "+" at the end of a balance pill. */
const BALANCE_ADD_CLASS =
  "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-capital-light";

const addIcon = svg`<svg
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 24 24"
  class="size-4"
  fill="none"
  stroke="currentColor"
  stroke-width="2.6"
  stroke-linecap="round"
  aria-hidden="true"
  focusable="false"
><path d="M12 6v12M6 12h12" /></svg>`;

/** The store's sections, in the order players look for them. */
const STORE_TABS: readonly {
  key: StoreTab;
  labelKey: string;
  icon: ShopIconId;
}[] = [
  { key: "featured", labelKey: "storefront.featured", icon: "featured" },
  { key: "cosmetics", labelKey: "store.cosmetics", icon: "skins" },
  { key: "effects", labelKey: "store.effects", icon: "effects" },
  { key: "bundles", labelKey: "store.bundles", icon: "bundles" },
  { key: "editions", labelKey: "store.editions.tab", icon: "editions" },
  {
    key: "subscriptions",
    labelKey: "store.subscriptions",
    icon: "subscriptions",
  },
  { key: "packs", labelKey: "store.packs", icon: "emeralds" },
  { key: "tribes", labelKey: "store.tribes", icon: "tribes" },
];

@customElement("store-modal")
export class StoreModal extends BaseModal {
  protected routerName = "store";
  private cosmetics: Cosmetics | null = null;
  private affiliateCode: string | null = null;
  private userMeResponse: UserMeResponse | false = false;
  // `userMeResponse` starts at `false`, which is also what "no session" looks
  // like, so a tab that renders a sign-in prompt on `false` would show it to a
  // logged-in player for the whole window before Main's first userMeResponse
  // broadcast (a Steam ticket exchange on desktop). This distinguishes the
  // two: nothing is asserted about the session until it has actually settled.
  // Reactive on its own, unlike `userMeResponse`: onUserMe() only calls
  // refresh() after the catalog fetch, and a settled no-session result must
  // not wait on a slow catalog before it may say so.
  @state() private authSettled = false;
  private cosmeticsSubTab: CosmeticsSubTab = "patterns";
  private inspected: ResolvedCosmetic | null = null;
  private previewingCosmetic: ResolvedCosmetic | null = null;
  private visibleGroups: readonly (readonly ResolvedCosmetic[])[] = [];
  /** The bundle whose contents dialog is open, if any. */
  private openedPack: ResolvedCosmetic | null = null;
  /** What the player typed in the header's search field. */
  @state() private search = "";
  /** Item keys the player hearted; kept on this device only. */
  @state() private wishlist: ReadonlySet<string> = loadWishlist();
  /** The colour picked on a shelf card, by the head key of its group. */
  @state() private picked: Record<string, string> = {};
  /** The item shown in the "Try it" dialog. */
  @state() private tryOn: ResolvedCosmetic | null = null;
  /** Items just bought, waiting for their reveal. */
  @state() private reveals: ResolvedCosmetic[] = [];
  /** The card the `item=` deep link points at. */
  @state() private highlightKey: string | null = null;
  private pendingScroll = false;
  /** Owned cosmetics at the last look, to tell what a purchase added. */
  private ownedSnapshot: { player: string; keys: Set<string> } | null = null;
  private userSettings = new UserSettings();
  /** Order of the cosmetics and bundles grids, remembered between visits. */
  @state() private sort: StoreSort = savedStoreSort();
  private readonly pages = new ProgressiveList(this);

  protected modalConfig() {
    if (this.affiliateCode) {
      // Affiliate mode: hide tabs, show only items associated with the code.
      return {};
    }
    // The tabs are drawn by the store itself (a left column of icon tabs, a
    // scrolling row on narrow screens); the shell only keeps the list so the
    // router and open({ tab }) can validate a tab. What players want first
    // comes first.
    return {
      hideTabs: true,
      tabs: STORE_TABS.map((tab) => ({
        key: tab.key,
        label: translateText(tab.labelKey),
      })),
    };
  }

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener("userMeResponse", this.onUserMeEvent);
    this.addEventListener("open-cosmetic-preview", this.onOpenCosmeticPreview);
    // Rows re-wrap on resize, so which currencies share a row changes with it.
    if (typeof ResizeObserver !== "undefined") {
      this.rowObserver ??= new ResizeObserver(() => alignPurchaseRows(this));
      this.rowObserver.observe(this);
    }
  }

  disconnectedCallback() {
    document.removeEventListener("userMeResponse", this.onUserMeEvent);
    this.removeEventListener(
      "open-cosmetic-preview",
      this.onOpenCosmeticPreview,
    );
    this.rowObserver?.disconnect();
    if (this.alignFrame !== null) cancelAnimationFrame(this.alignFrame);
    this.alignFrame = null;
    super.disconnectedCallback();
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    // Closed, the store stays mounted and hidden by CSS; re-rendering its
    // whole catalog there made every return to the play page stutter. Only
    // the closing render runs, to drop the preview and pack overlays, and
    // open() renders it afresh anyway.
    return (
      !this.inline ||
      !this.hasUpdated ||
      this.isModalOpen ||
      changed.has("isModalOpen")
    );
  }

  protected updated(changed: PropertyValues) {
    super.updated(changed);
    // The cards are nested components, so their purchase buttons only exist
    // (and only have positions) after their own updates commit — a frame later.
    alignPurchaseRows(this);
    this.syncEffectReveal();
    this.revealHighlight();
    if (typeof requestAnimationFrame === "undefined") return;
    this.alignFrame ??= requestAnimationFrame(() => {
      this.alignFrame = null;
      alignPurchaseRows(this);
    });
  }

  /** Tells the effects grid which item a deep link points at. */
  private syncEffectReveal(): void {
    const grid = this.querySelector<EffectsGrid>("effects-grid");
    if (grid === null) return;
    const key = this.pendingScroll ? this.highlightKey : null;
    if (grid.revealKey !== key) grid.revealKey = key;
  }

  private onUserMeEvent = (event: Event) => {
    const customEvent = event as CustomEvent<UserMeResponse | false>;
    this.onUserMe(customEvent.detail);
  };

  private onOpenCosmeticPreview = (event: Event) => {
    const customEvent = event as CustomEvent<ResolvedCosmetic>;
    this.previewingCosmetic = customEvent.detail;
    this.requestUpdate();
  };

  private rowObserver: ResizeObserver | null = null;
  private alignFrame: number | null = null;

  async onUserMe(userMeResponse: UserMeResponse | false) {
    this.userMeResponse = userMeResponse;
    this.authSettled = true;
    this.cosmetics = await fetchCosmetics();
    this.detectNewlyOwned();
    this.selectVisible(this.groupsForTab(this.activeTab));
    await this.refresh();
  }

  private renderBalances(): TemplateResult | typeof nothing {
    if (this.userMeResponse === false) return nothing;
    const currency = this.userMeResponse.player.currency;
    if (currency === undefined) return nothing;
    const hard = Number(currency.hard);
    const soft = Number(currency.soft);
    const getEmeralds = translateText("storefront.get_emeralds");
    const earnMedals = translateText("storefront.earn_medals_short");
    return html`<div
      data-store-balances
      role="group"
      aria-label=${translateText("storefront.balance_label")}
      class="flex items-center gap-2"
    >
      <span
        data-balance="hard"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/10 pl-3 pr-1 font-display text-sm font-bold tabular-nums text-emerald-100"
      >
        <span
          class="inline-flex items-center gap-1.5"
          aria-label=${`${hard.toLocaleString()} ${translateText("cosmetics.hard")}`}
          title=${translateText("cosmetics.hard")}
          ><plutonium-icon .size=${20}></plutonium-icon
          >${hard.toLocaleString()}</span
        >
        <button
          type="button"
          data-balance-add="hard"
          aria-label=${getEmeralds}
          title=${getEmeralds}
          class="${BALANCE_ADD_CLASS} border-emerald-300/50 bg-emerald-400/20 text-emerald-50 hover:bg-emerald-400/40"
          @click=${() => this.chooseTab("packs")}
        >
          ${addIcon}
        </button>
      </span>
      <span
        data-balance="soft"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/10 pl-3 pr-1 font-display text-sm font-bold tabular-nums text-amber-100"
      >
        <span
          class="inline-flex items-center gap-1.5"
          aria-label=${`${soft.toLocaleString()} ${translateText("cosmetics.soft")}`}
          title=${translateText("cosmetics.soft")}
          ><cap-icon .size=${20}></cap-icon>${soft.toLocaleString()}</span
        >
        <button
          type="button"
          data-balance-add="soft"
          aria-label=${earnMedals}
          title=${earnMedals}
          class="${BALANCE_ADD_CLASS} border-amber-200/50 bg-amber-300/20 text-amber-50 hover:bg-amber-300/40"
          @click=${() => this.goEarnMedals()}
        >
          ${addIcon}
        </button>
      </span>
    </div>`;
  }

  /** Medals are earned by playing: the challenges page says how. */
  private goEarnMedals(): void {
    this.close();
    window.showPage?.("page-challenges");
  }

  private renderHeader(): TemplateResult {
    const discount = shopDiscountPercent(this.userMeResponse);
    return html`<div class="border-b border-white/10 px-4 py-3 lg:px-6">
      ${modalHeader({
        title: translateText("store.title"),
        onBack: () => this.close(),
        ariaLabel: translateText("common.back"),
        padded: false,
        showDivider: false,
        leftClassName: "flex-none",
        titleClassName: "!text-2xl",
        rightContent: html`<div
          class="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-1"
        >
          ${this.affiliateCode ? nothing : this.renderSearch()}
          ${discount > 0
            ? html`<span
                data-store-discount
                class="rounded-full border border-amber-300/50 bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-200"
                title=${translateText("store.subscriber_discount_info")}
                >${translateText("store.subscriber_discount", {
                  percent: discount,
                })}</span
              >`
            : nothing}
          ${this.renderBalances()}
          <support-creator-button
            class="no-crazygames"
            .userMe=${this.userMeResponse}
            @creator-changed=${() => this.requestUpdate()}
          ></support-creator-button>
          <not-logged-in-warning></not-logged-in-warning>
        </div>`,
      })}
    </div>`;
  }

  private renderSearch(): TemplateResult {
    return html`<label
      class="relative block w-full min-w-0 sm:w-72 sm:flex-none"
    >
      <span class="sr-only">${translateText("storefront.search_label")}</span>
      <span
        class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/50"
        >${shopIcon("search", "size-5")}</span
      >
      <input
        type="search"
        data-store-search
        .value=${this.search}
        placeholder=${translateText("storefront.search_placeholder")}
        autocomplete="off"
        class="min-h-11 w-full rounded-xl border border-white/15 bg-black/35 py-2 pl-10 pr-3 text-sm text-white placeholder:text-white/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-capital-light"
        @input=${(event: Event) =>
          this.setSearch((event.target as HTMLInputElement).value)}
      />
    </label>`;
  }

  private setSearch(value: string): void {
    this.search = value;
    this.highlightKey = null;
    this.pages.reset();
    this.requestUpdate();
  }

  private resolvedPurchasables(): ResolvedCosmetic[] {
    return resolveCosmetics(
      this.cosmetics,
      this.userMeResponse,
      this.affiliateCode,
    ).filter((resolved) => resolved.relationship === "purchasable");
  }

  private cosmeticsGroups(
    tab: CosmeticsSubTab,
  ): readonly (readonly ResolvedCosmetic[])[] {
    const items = this.resolvedPurchasables();
    if (tab === "flags") {
      return this.sorted(
        items.filter((resolved) => resolved.type === "flag").map((r) => [r]),
      );
    }
    if (tab === "crowns") {
      return this.sorted(
        items.filter((resolved) => resolved.type === "crown").map((r) => [r]),
      );
    }
    return this.sorted(
      groupCosmeticVariants(
        items.filter(
          (resolved) => resolved.type === "pattern" || resolved.type === "skin",
        ),
      ),
    );
  }

  private sorted(
    groups: readonly (readonly ResolvedCosmetic[])[],
  ): readonly (readonly ResolvedCosmetic[])[] {
    return sortStoreGroups(groups, this.sort, cosmeticSelectionLabel);
  }

  private setSort(sort: StoreSort): void {
    this.sort = sort;
    saveStoreSort(sort);
    this.pages.reset();
    this.selectVisible(this.groupsForTab(this.activeTab));
    this.requestUpdate();
  }

  // The order picker above the cosmetics and bundles grids.
  private renderSortBar(): TemplateResult {
    return html`<div
      data-store-sort
      role="group"
      aria-label=${translateText("store.sort.label")}
      class="flex flex-wrap items-center justify-end gap-1.5 px-4 pt-3"
    >
      <span class="mr-1 text-xs font-semibold text-white/45"
        >${translateText("store.sort.label")}</span
      >
      ${STORE_SORTS.map((sort) => {
        const active = this.sort === sort;
        return html`<button
          type="button"
          data-sort=${sort}
          aria-pressed=${active}
          class="rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${active
            ? "border-brand/60 bg-brand/15 text-brand-light"
            : "border-white/10 bg-white/[0.03] text-white/55 hover:border-white/25 hover:text-white/85"}"
          @click=${() => this.setSort(sort)}
        >
          ${translateText(`store.sort.${sort}`)}
        </button>`;
      })}
    </div>`;
  }

  private groupsForTab(tab: string): readonly (readonly ResolvedCosmetic[])[] {
    if (this.affiliateCode) {
      return groupCosmeticVariants(
        this.resolvedPurchasables().filter((resolved) => {
          const c = resolved.cosmetic;
          return (
            c !== null &&
            "affiliateCode" in c &&
            c.affiliateCode === this.affiliateCode
          );
        }),
      );
    }
    if (tab === "cosmetics") {
      return this.cosmeticsGroups(this.cosmeticsSubTab);
    }
    if (tab === "effects") {
      return this.resolvedPurchasables()
        .filter((resolved) => resolved.type === "effect")
        .map((resolved) => [resolved]);
    }
    if (tab === "packs") {
      // A row of packs bought with medals, then a row bought with money,
      // each from smallest to largest.
      return this.resolvedPurchasables()
        .filter((resolved) => resolved.type === "pack")
        .sort((a, b) => packOrder(a) - packOrder(b))
        .map((resolved) => [resolved]);
    }
    if (tab === "bundles") {
      // Owned and partially owned bundles stay listed (as a status, not a
      // buy button) so the player can see why one isn't for sale to them.
      const bundles = resolveCosmetics(
        this.cosmetics,
        this.userMeResponse,
        this.affiliateCode,
      )
        .filter(
          (resolved) =>
            resolved.type === "cosmeticPack" &&
            // Clan packs are bought from the clan's page.
            !(resolved.cosmetic as CosmeticPack).clanOnly &&
            (resolved.relationship !== "blocked" ||
              this.ownedPackItemNames(resolved).length > 0),
        )
        .map((resolved) => [resolved]);
      return this.sorted(bundles);
    }
    if (tab === "subscriptions") {
      return resolveCosmetics(
        this.cosmetics,
        this.userMeResponse,
        this.affiliateCode,
      )
        .filter(
          (resolved) =>
            resolved.type === "subscription" &&
            (resolved.relationship === "purchasable" ||
              resolved.relationship === "owned"),
        )
        .map((resolved) => [resolved]);
    }
    return [];
  }

  private inspect(resolved: ResolvedCosmetic): void {
    this.inspected = resolved;
    this.requestUpdate();
  }

  // Activating a bundle also opens its contents: the card only has room to
  // tile a few items, so the dialog is where each one is shown with its name.
  private activate(resolved: ResolvedCosmetic): void {
    if (resolved.type === "cosmeticPack") this.openedPack = resolved;
    if (isPreviewableCosmetic(resolved)) this.previewingCosmetic = resolved;
    this.inspect(resolved);
  }

  private closePack(): void {
    this.openedPack = null;
    this.requestUpdate();
  }

  private reconcileInspection(
    groups: readonly (readonly ResolvedCosmetic[])[],
  ): void {
    const visible = groups.flat();
    const current = visible.find((item) => item.key === this.inspected?.key);
    this.inspected = current ?? groups[0]?.[0] ?? null;
  }

  private selectVisible(
    groups: readonly (readonly ResolvedCosmetic[])[],
  ): void {
    this.visibleGroups = groups;
    this.reconcileInspection(groups);
  }

  protected onTabEnter(key: string): void {
    this.selectVisible(this.groupsForTab(key));
    this.requestUpdate();
  }

  private setCosmeticsSubTab(tab: CosmeticsSubTab): void {
    this.cosmeticsSubTab = tab;
    this.selectVisible(this.cosmeticsGroups(tab));
    this.requestUpdate();
  }

  /** Display names of the bundle's items the player already owns. */
  private ownedPackItemNames(resolved: ResolvedCosmetic): string[] {
    return ownedPackItems(
      resolved.cosmetic as CosmeticPack,
      this.userMeResponse,
    ).map((item) => {
      const found = findPackItem(item, resolved.packItems ?? []);
      return found ? cosmeticSelectionLabel(found) : item.name;
    });
  }

  // Same box as a purchase button (w-full, min-h-11, text-base) so an owned
  // tier or bundle reads as a peer of its neighbours' buy action instead of
  // a small tag tucked to one side of the card.
  private renderStatus(text: string, muted = false): TemplateResult {
    return html`<span
      data-store-status
      class="mt-2 flex min-h-11 w-full items-center justify-center rounded-lg border px-2 py-1.5 text-center font-bold ${muted
        ? "border-white/15 bg-white/5 text-xs text-white/60"
        : "border-emerald-500/40 bg-emerald-500/15 text-base text-emerald-300"}"
      >${text}</span
    >`;
  }

  private renderCardAction(
    active: ResolvedCosmetic,
    userHasSubscription: boolean,
  ): TemplateResult {
    if (active.type === "subscription" && active.relationship === "owned") {
      const longHistory =
        ((active.cosmetic as Subscription).historyDays ?? 0) > 0;
      return html`${this.renderStatus(translateText("store.subscribed"))}
      ${longHistory
        ? html`<button
            type="button"
            data-store-history
            class="mt-2 flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-sm font-semibold text-white/85 hover:bg-white/10"
            @click=${() => openGameHistory()}
          >
            ${uiIcon("history", "size-5")}
            ${translateText("cosmetics.view_game_history")}
          </button>`
        : nothing}`;
    }
    if (active.type === "cosmeticPack") {
      if (active.relationship === "owned") {
        return this.renderStatus(translateText("store.pack_owned"));
      }
      if (active.relationship === "blocked") {
        return this.renderStatus(
          translateText("store.pack_partially_owned", {
            items: this.ownedPackItemNames(active).join(", "),
          }),
          true,
        );
      }
    }
    return this.renderPurchaseAction(active, userHasSubscription);
  }

  private renderCosmeticCards(
    groups: readonly (readonly ResolvedCosmetic[])[] = this.visibleGroups,
    userHasSubscription = false,
    cardClass = "block h-full min-w-0",
  ): TemplateResult {
    return html`${groups.map((group) => {
      const focused = group.find((item) => item.key === this.inspected?.key);
      const active = focused ?? group[0];
      const action = html`${this.renderBundleExtras(
        active,
      )}${this.renderToolsRow(active)}${this.renderCardAction(
        active,
        userHasSubscription,
      )}`;
      return html`<cosmetic-card
        data-store-product
        data-cosmetic-key=${group[0].key}
        data-cosmetic-group-keys=${group.map((item) => item.key).join(" ")}
        data-store-highlight=${this.isHighlighted(group) ? "true" : nothing}
        class=${cardClass}
        .resolved=${group[0]}
        .variants=${group.length > 1 ||
        group[0].type === "pattern" ||
        group[0].type === "skin"
          ? group
          : []}
        .activeVariantKey=${active.key}
        .actionContent=${action}
        state=${focused ? "focused" : "idle"}
        .onActivate=${(resolved: ResolvedCosmetic) => this.activate(resolved)}
        .onVariantActivate=${(resolved: ResolvedCosmetic) =>
          this.inspect(resolved)}
      ></cosmetic-card>`;
    })}`;
  }

  /** The wallet, for the "balance after" line of the purchase confirmation. */
  private balances(): { hard: number | null; soft: number | null } | null {
    if (this.userMeResponse === false) return null;
    const currency = this.userMeResponse.player.currency;
    if (currency === undefined) return null;
    return { hard: Number(currency.hard), soft: Number(currency.soft) };
  }

  private isHighlighted(group: readonly ResolvedCosmetic[]): boolean {
    return (
      this.highlightKey !== null &&
      group.some((item) => item.key === this.highlightKey)
    );
  }

  /** "Try it" and the heart, for items that can be tried or hearted. */
  private renderToolsRow(
    resolved: ResolvedCosmetic,
  ): TemplateResult | typeof nothing {
    if (
      resolved.relationship !== "purchasable" &&
      resolved.type !== "cosmeticPack"
    ) {
      return nothing;
    }
    if (resolved.type === "pack" || resolved.type === "subscription") {
      return nothing;
    }
    return html`<div class="mb-1">
      ${cardTools(resolved, this.storeView())}
    </div>`;
  }

  /** Collection progress, honest savings and the set-completion line. */
  private renderBundleExtras(
    resolved: ResolvedCosmetic,
  ): TemplateResult | typeof nothing {
    if (resolved.type !== "cosmeticPack" || resolved.cosmetic === null) {
      return nothing;
    }
    const discount = shopDiscountPercent(this.userMeResponse);
    return html`<div class="mb-2">
      ${bundleExtras(
        resolved,
        this.storeView(),
        resolved.relationship === "purchasable"
          ? bundleSavings(resolved, discount)
          : null,
        setCompletion(resolved, discount),
      )}
    </div>`;
  }

  private renderPurchaseAction(
    resolved: ResolvedCosmetic,
    userHasSubscription: boolean,
  ): TemplateResult {
    const priced = resolved.cosmetic as {
      name?: string;
      product?: Product | null;
      priceHard?: number;
      priceSoft?: number;
      rarity?: string;
    } | null;
    const isPurchasable = resolved.relationship === "purchasable";
    // Only packs and subscriptions still check out in USD; cosmetics are
    // currency-only (their catalog product is always null now, but a cached
    // cosmetics.json may still carry one — never render a dollar button).
    const product =
      isPurchasable &&
      (resolved.type === "pack" || resolved.type === "subscription")
        ? (priced?.product ?? null)
        : null;
    // Money-priced emerald packs check out through Mollie's page, like the
    // custom amount, never the inline card form.
    const moneyPrice =
      isPurchasable && resolved.type === "pack"
        ? packMoneyPrice(resolved.cosmetic as Pack)
        : null;
    // One price function feeds the cards, shelves, dialogs and this button, so
    // a thing costs the same wherever it is shown. Subscribers pay less in
    // emeralds for cosmetics and bundles; emerald packs and subscriptions keep
    // their price, and medal prices never move.
    const price = itemPrice(resolved, shopDiscountPercent(this.userMeResponse));
    const listPriceHard = isPurchasable ? priced?.priceHard : undefined;
    const priceHard = price.hard;
    const priceSoft = price.soft;
    const purchase = (method: "dollar" | "hard" | "soft") =>
      purchaseCosmetic(resolved, method);
    // Currency packs check out inline (wallet button / in-page card form)
    // when the display price parses; anything else — including subscriptions,
    // which are recurring and not a PaymentIntent — keeps the redirect flow,
    // which is also what an unparseable price degrades to.
    const amountCents =
      resolved.type === "pack" &&
      moneyPrice === null &&
      product !== null &&
      priced?.name !== undefined
        ? priceStringToCents(product.price)
        : null;
    const inlineCheckout =
      amountCents !== null
        ? {
            request: {
              kind: "currency_pack" as const,
              packName: priced!.name!,
            },
            amountCents,
            successMessageKey: "store.currency_pack_purchase_success",
          }
        : null;
    // Reserved currency lines are assigned per visual row by
    // alignPurchaseRows() once the grid has laid out.
    return html`<purchase-button
      .product=${product}
      .dollarPrice=${moneyPrice ?? ""}
      .dollarLabelKey=${moneyPrice
        ? "store.pay"
        : resolved.type === "subscription" && userHasSubscription
          ? "store.switch_button"
          : ""}
      .inlineCheckout=${inlineCheckout}
      .priceHard=${priceHard ?? null}
      .listPriceHard=${priceHard !== listPriceHard
        ? (listPriceHard ?? null)
        : null}
      .priceSoft=${priceSoft ?? null}
      .balances=${this.balances()}
      .rarity=${priced?.rarity ?? "common"}
      .itemName=${cosmeticSelectionLabel(resolved)}
      .priceSuffix=${resolved.type === "subscription"
        ? translateText("store.price_per_month")
        : ""}
      .onPurchaseDollar=${product || moneyPrice
        ? () => purchase("dollar")
        : undefined}
      .onPurchaseHard=${priceHard !== undefined
        ? () => purchase("hard")
        : undefined}
      .onPurchaseSoft=${priceSoft !== undefined
        ? () => purchase("soft")
        : undefined}
    ></purchase-button>`;
  }

  private renderBrowserLayout(
    cards: TemplateResult,
    gridClass = "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4",
  ): TemplateResult {
    return html`<div data-store-browser class="grid grid-cols-1 gap-4 p-3">
      <div data-store-grid class=${gridClass}>${cards}</div>
    </div>`;
  }

  private renderBrowser(
    groups: readonly (readonly ResolvedCosmetic[])[],
    options: StoreBrowserOptions,
  ): TemplateResult {
    const page = this.pages.page(
      "store-grid",
      `${this.affiliateCode ?? ""}:${this.activeTab}:${this.cosmeticsSubTab}`,
      groups,
    );
    const cards =
      groups.length === 0
        ? options.trailingContent
          ? html``
          : html`<div
              class=${`${options.emptyClass ?? "col-span-full"} py-8 text-center text-sm font-medium text-white/45`}
            >
              ${translateText(options.emptyTranslationKey)}
            </div>`
        : this.renderCosmeticCards(
            page.items,
            options.userHasSubscription,
            options.cardClass,
          );
    return this.renderBrowserLayout(
      html`${cards}${page.more}${options.trailingContent ?? ""}`,
      options.gridClass,
    );
  }

  // Skins / Flags / Crowns grouped under one top-level tab; a sub-tab bar
  // (styled like effects-grid's) picks which grid shows.
  private renderCosmeticsPanel(): TemplateResult {
    const emptyKey =
      this.cosmeticsSubTab === "flags"
        ? "store.no_flags"
        : this.cosmeticsSubTab === "crowns"
          ? "store.no_crowns"
          : "store.no_skins";
    return html`
      <div
        class="flex items-center justify-center gap-6 border-b border-white/10 px-4"
      >
        ${COSMETICS_SUB_TABS.map((tab) => {
          const active = this.cosmeticsSubTab === tab;
          return html`<button
            class="-mb-px whitespace-nowrap border-b-2 px-4 py-3 font-display text-sm font-semibold transition-colors ${active
              ? "border-brand text-brand-light"
              : "border-transparent text-white/40 hover:text-white/70"}"
            @click=${() => this.setCosmeticsSubTab(tab)}
          >
            ${translateText(`store.${tab}`)}
          </button>`;
        })}
      </div>
      ${this.renderSortBar()}
      ${this.renderBrowser(this.visibleGroups, {
        emptyTranslationKey: emptyKey,
      })}
    `;
  }

  private renderEffectGrid(): TemplateResult {
    // A sub-tab per effectType (Boat Trail / Nuke Trail); each tab opens that
    // type's grid. Tabs are always present, even when a type has nothing to buy.
    return html`<effects-grid
      mode="purchase"
      tabbed
      .cosmetics=${this.cosmetics}
      .userMeResponse=${this.userMeResponse}
      .affiliateCode=${this.affiliateCode}
      .focusedKey=${this.inspected?.key ?? null}
      .revealKey=${this.pendingScroll ? this.highlightKey : null}
      .onPurchaseFocus=${(item: ResolvedCosmetic) => this.activate(item)}
      .renderPurchaseAction=${(item: ResolvedCosmetic) =>
        html`<div class="mb-1">${cardTools(item, this.storeView())}</div>
          ${this.renderPurchaseAction(item, false)}`}
      .onVisiblePurchaseItemsChange=${(items: readonly ResolvedCosmetic[]) => {
        this.selectVisible(items.map((item) => [item]));
        this.requestUpdate();
      }}
    ></effects-grid>`;
  }

  private renderPackGrid(): TemplateResult {
    // Fixed packs are bought with medals, or with real money when they carry
    // a priceCents (with a bonus); the custom-amount card that follows them
    // sells any amount of emeralds for real money (€ or $, by language).
    return this.renderBrowser(this.visibleGroups, {
      emptyTranslationKey: "store.no_packs",
      trailingContent: html`<custom-currency-card
        class="block w-[calc(50%-0.5rem)] max-w-48 shrink-0 sm:w-48"
      ></custom-currency-card>`,
      // Five 12rem cards and their gaps per row on wide screens, so the medal
      // packs and the money packs each fill a row and the custom card sits
      // alone below them.
      gridClass:
        "mx-auto max-w-[68rem] flex flex-wrap items-stretch justify-center content-start gap-4 p-4 sm:p-8",
      cardClass: "block w-[calc(50%-0.5rem)] max-w-48 shrink-0 sm:w-48",
      emptyClass: "w-full py-8 text-center text-sm font-medium text-white/45",
    });
  }

  private renderBundleGrid(): TemplateResult {
    return html`${this.renderCompletions()}${this.renderSortBar()}${this.renderBrowser(
      this.visibleGroups,
      {
        emptyTranslationKey: "store.no_bundles",
      },
    )}`;
  }

  /**
   * A bundle's contents. Rendered with the header overlays, not inside the
   * Bundles grid, so "See contents" works from every tab (the Featured hero
   * included).
   */
  private renderPackContents(): TemplateResult | typeof nothing {
    if (!this.openedPack || this.previewingCosmetic) return nothing;
    // The dialog is portaled above the modal's stacking context, so a preview
    // opened from one of its items would render underneath it. Yield to the
    // preview; the dialog comes back when it closes.
    return html`<pack-contents-dialog
      .pack=${this.openedPack}
      .actionContent=${this.renderCardAction(this.openedPack, false)}
      @close=${() => this.closePack()}
    ></pack-contents-dialog>`;
  }

  private renderSubscriptionGrid(): TemplateResult {
    // Drives the "Switch" label on the other tiers' buy buttons. A granted
    // player is deliberately NOT counted (OPE-440): they have nothing to
    // switch from — nobody is billing them — so every tier, theirs included,
    // is a first purchase and reads as a plain price.
    const sub =
      this.userMeResponse === false
        ? null
        : this.userMeResponse.player.subscription;
    const userHasSubscription = sub !== null && !isGrantedSubscription(sub);
    return this.renderBrowser(this.visibleGroups, {
      emptyTranslationKey: "store.no_subscriptions",
      userHasSubscription,
      // What the game on Steam adds, beside the tiers: to wishlist on the
      // website, already bought in the Steam app.
      trailingContent: html`<steam-edition-card
        class="block w-[calc(50%-0.5rem)] max-w-48 shrink-0 sm:w-48"
        ?owned=${isDesktopShell()}
      ></steam-edition-card>`,
      gridClass:
        "flex flex-wrap items-stretch justify-center content-start gap-4 p-4 sm:p-8",
      cardClass: "block w-[calc(50%-0.5rem)] max-w-48 shrink-0 sm:w-48",
      emptyClass: "w-full py-8 text-center text-sm font-medium text-white/45",
    });
  }

  // ---- the shared view of the store (shelves, hero, tools) -------------

  private storeItems(): ResolvedCosmetic[] {
    return resolveCosmetics(
      this.cosmetics,
      this.userMeResponse,
      this.affiliateCode,
    );
  }

  private playerName(): string {
    try {
      return localStorage.getItem("username") ?? translateText("shop.you");
    } catch {
      return translateText("shop.you");
    }
  }

  private currentLook(): Look {
    return equippedLook(this.storeItems(), this.userSettings, this.cosmetics);
  }

  private storeView(): StoreView {
    return {
      discount: shopDiscountPercent(this.userMeResponse),
      look: this.currentLook(),
      playerName: this.playerName(),
      wishlist: this.wishlist,
      picked: this.picked,
      highlightKey: this.highlightKey,
      onTry: (item) => (this.tryOn = item),
      onToggleWish: (key) => this.toggleWish(key),
      onPick: (head, variant) =>
        (this.picked = { ...this.picked, [head.key]: variant.key }),
      onOpenBundle: (item) => this.activate(item),
    };
  }

  private toggleWish(key: string): void {
    this.wishlist = toggledWishlist(this.wishlist, key);
    saveWishlist(this.wishlist);
  }

  // ---- navigation --------------------------------------------------------

  private renderNav(): TemplateResult {
    const tabs = STORE_TABS;
    return html`<nav
      data-store-nav
      role="tablist"
      aria-label=${translateText("storefront.nav_label")}
      class="sticky top-0 z-20 flex shrink-0 gap-1.5 overflow-x-auto border-b border-white/10 bg-[#08110e]/95 px-3 py-2 backdrop-blur lg:w-56 lg:flex-col lg:self-start lg:overflow-visible lg:border-b-0 lg:border-r lg:bg-transparent lg:px-3 lg:py-4 lg:backdrop-blur-none"
      @keydown=${(event: KeyboardEvent) => {
        const delta =
          event.key === "ArrowRight" || event.key === "ArrowDown"
            ? 1
            : event.key === "ArrowLeft" || event.key === "ArrowUp"
              ? -1
              : 0;
        if (delta === 0) return;
        const index = tabs.findIndex((tab) => tab.key === this.activeTab);
        const next = tabs[(index + delta + tabs.length) % tabs.length];
        this.chooseTab(next.key);
        event.preventDefault();
        void this.updateComplete.then(() =>
          this.querySelector<HTMLButtonElement>(
            `[data-store-tab="${next.key}"]`,
          )?.focus(),
        );
      }}
    >
      ${tabs.map((tab) => {
        const active = tab.key === this.activeTab;
        const lit = active && this.search === "";
        return html`<button
          type="button"
          role="tab"
          data-store-tab=${tab.key}
          aria-selected=${active ? "true" : "false"}
          tabindex=${active ? "0" : "-1"}
          class="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-xl border px-3.5 py-2 text-left font-display text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light lg:w-full ${lit
            ? "border-emerald-400/70 bg-emerald-500/15 text-white"
            : "border-transparent bg-transparent text-white/65 hover:bg-white/10 hover:text-white"}"
          @click=${() => this.chooseTab(tab.key)}
        >
          <span class=${lit ? "text-capital-light" : ""}
            >${shopIcon(tab.icon, "size-5")}</span
          >
          ${translateText(tab.labelKey)}
        </button>`;
      })}
    </nav>`;
  }

  private chooseTab(key: StoreTab): void {
    // Picking a section leaves a search and any deep-link highlight behind.
    this.search = "";
    this.highlightKey = null;
    this.setActiveTab(key);
    this.requestUpdate();
  }

  // ---- search ------------------------------------------------------------

  /** Every item for sale that matches the search, across all sections. */
  private searchResults(): readonly (readonly ResolvedCosmetic[])[] {
    const items = this.storeItems();
    const bundles = items
      .filter(
        (item) =>
          item.type === "cosmeticPack" &&
          !(item.cosmetic as CosmeticPack).clanOnly &&
          (item.relationship === "purchasable" ||
            item.relationship === "owned"),
      )
      .map((item) => [item]);
    return searchGroups(
      [...sellableGroups(items), ...bundles],
      this.search,
      cosmeticSelectionLabel,
    );
  }

  private renderSearchResults(): TemplateResult {
    const groups = this.searchResults();
    const query = this.search.trim();
    const page = this.pages.page("store-grid", `search:${query}`, groups);
    return html`<div data-store-search-results class="p-3 sm:p-5">
      <h2 class="mb-3 font-display text-xl font-bold text-white">
        ${translateText("storefront.search_results", { query })}
      </h2>
      ${groups.length === 0
        ? html`<p
            data-store-search-empty
            class="py-8 text-center text-sm text-white/55"
          >
            ${translateText("storefront.empty_search", { query })}
          </p>`
        : html`<div
            data-store-grid
            class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
          >
            ${this.renderCosmeticCards(page.items)}${page.more}
          </div>`}
    </div>`;
  }

  // ---- the Featured landing tab ------------------------------------------

  private renderFeatured(): TemplateResult {
    const selection = featuredSelection(this.storeItems(), {
      discountPercent: shopDiscountPercent(this.userMeResponse),
      wishlist: this.wishlist,
    });
    return featuredTab(selection, this.storeView(), {
      wishlistGroups: selection.wishlist,
    });
  }

  /** The sets the player has started, above the Bundles grid. */
  private renderCompletions(): TemplateResult | typeof nothing {
    const entries = setsToComplete(
      this.storeItems(),
      shopDiscountPercent(this.userMeResponse),
    );
    if (entries.length === 0) return nothing;
    const view = this.storeView();
    return html`<section data-store-completions class="px-3 pt-3 sm:px-5">
      <h3 class="mb-2 font-display text-xl font-bold text-white">
        ${translateText("storefront.complete_title")}
      </h3>
      <div class="flex flex-col gap-3">
        ${entries.map((entry) => completionPanel(entry, view))}
      </div>
    </section>`;
  }

  // ---- overlays: try it on, the reveal after a purchase -------------------

  private renderTryOn(): TemplateResult | typeof nothing {
    const item = this.tryOn;
    if (item === null) return nothing;
    // Always the live record, so a price or ownership change shows at once.
    const live =
      this.storeItems().find((candidate) => candidate.key === item.key) ?? item;
    return html`<try-on-dialog
      .resolved=${live}
      .look=${this.currentLook()}
      .playerName=${this.playerName()}
      .owned=${live.relationship === "owned"}
      .actionContent=${live.relationship === "purchasable"
        ? html`<div data-try-on-action>
            ${this.renderPurchaseAction(live, false)}
          </div>`
        : nothing}
      @try-close=${() => (this.tryOn = null)}
    ></try-on-dialog>`;
  }

  private renderReveal(): TemplateResult | typeof nothing {
    const item = this.reveals[0];
    if (item === undefined) return nothing;
    return html`<unlock-reveal
      .resolved=${item}
      .inventoryLink=${true}
      @unlock-equip=${(event: CustomEvent<ResolvedCosmetic>) => {
        equipCosmetic(event.detail, this.userSettings);
        window.dispatchEvent(
          new CustomEvent("show-message", {
            detail: {
              message: translateText("inventory.selected_cosmetic", {
                name: cosmeticSelectionLabel(event.detail),
              }),
              duration: 2000,
            },
          }),
        );
        this.reveals = this.reveals.slice(1);
      }}
      @unlock-close=${() => (this.reveals = this.reveals.slice(1))}
      @unlock-inventory=${() => {
        const category = categoryOf(item) as CollectionCategory | null;
        this.reveals = [];
        this.close();
        window.location.hash = `modal=inventory&tab=${category ?? "skins"}`;
      }}
    ></unlock-reveal>`;
  }

  /**
   * Looks at what the player owns now against the last look, so what a
   * purchase just added is revealed. The first look at an account (a new
   * session, another player) reveals nothing: the back catalogue is never
   * replayed as new. The payment itself is untouched; this only reads the
   * profile the purchase flow already broadcast.
   */
  private detectNewlyOwned(): void {
    if (this.userMeResponse === false || this.cosmetics === null) {
      this.ownedSnapshot = null;
      return;
    }
    const items = this.storeItems();
    const player = this.userMeResponse.player.publicId ?? "";
    const snapshot = this.ownedSnapshot;
    const before =
      snapshot !== null && snapshot.player === player ? snapshot.keys : null;
    const fresh = newlyOwnedItems(before, items);
    this.ownedSnapshot = { player, keys: new Set(ownedCosmeticKeys(items)) };
    if (fresh.length === 0) return;
    this.reveals = [...this.reveals, ...fresh];
    this.tryOn = null;
    // The inventory would reveal the same items again on its next visit.
    markSeenByInventory(fresh.map((item) => item.key));
  }

  // ---- deep link: item=<key> ----------------------------------------------

  /** The store section and cosmetics sub-tab that sell an item. */
  private locate(item: ResolvedCosmetic): {
    tab: StoreTab;
    sub?: CosmeticsSubTab;
  } {
    switch (categoryOf(item)) {
      case "skins":
        return { tab: "cosmetics", sub: "patterns" };
      case "flags":
        return { tab: "cosmetics", sub: "flags" };
      case "crowns":
        return { tab: "cosmetics", sub: "crowns" };
      case "effects":
        return { tab: "effects" };
      case "sets":
        return { tab: "bundles" };
      default:
        return { tab: item.type === "pack" ? "packs" : "cosmetics" };
    }
  }

  /** Points the store at an item: right section, then scroll and highlight. */
  private focusItem(key: string): void {
    const target = this.storeItems().find((item) => item.key === key);
    if (target === undefined) return;
    const place = this.locate(target);
    if (place.sub !== undefined) this.cosmeticsSubTab = place.sub;
    this.search = "";
    this.highlightKey = key;
    this.pendingScroll = true;
    if (this.activeTab !== place.tab) this.setActiveTab(place.tab);
    else this.onTabEnter(place.tab);
    // Make sure the card is on the page the progressive list renders.
    const index = this.visibleGroups.findIndex((group) =>
      group.some((item) => item.key === key),
    );
    if (index >= 0) this.pages.ensure("store-grid", index + 1);
  }

  /** Scrolls to the highlighted card once it exists in the DOM. */
  private revealHighlight(): void {
    if (!this.pendingScroll || this.highlightKey === null) return;
    const key = this.highlightKey;
    const target = [
      ...this.querySelectorAll<HTMLElement>("[data-cosmetic-group-keys]"),
    ].find((el) =>
      (el.dataset.cosmeticGroupKeys ?? "").split(" ").includes(key),
    );
    if (target === undefined) return;
    this.pendingScroll = false;
    target.scrollIntoView({
      block: "center",
      behavior: reduceMotionEnabled() ? "auto" : "smooth",
    });
  }

  protected renderHeaderSlot() {
    return html`${this.renderHeader()}
    ${this.previewingCosmetic
      ? html`<cosmetic-preview-modal
          .resolved=${this.previewingCosmetic}
          @close-preview=${() => {
            this.previewingCosmetic = null;
            this.requestUpdate();
          }}
        ></cosmetic-preview-modal>`
      : ""}
    ${this.renderPackContents()} ${this.renderTryOn()} ${this.renderReveal()}`;
  }

  private renderTabContent(key: string): TemplateResult {
    if (this.search.trim() !== "") return this.renderSearchResults();
    switch (key as StoreTab) {
      case "featured":
        return this.renderFeatured();
      case "cosmetics":
        return this.renderCosmeticsPanel();
      case "bundles":
        return this.renderBundleGrid();
      case "effects":
        return this.renderEffectGrid();
      case "subscriptions":
        return this.renderSubscriptionGrid();
      case "editions":
        // Says whether the player owns the Deluxe: wait for the session.
        if (!this.authSettled) return html``;
        return html`<store-editions
          .userMeResponse=${this.userMeResponse}
        ></store-editions>`;
      case "tribes":
        return this.renderTribeGrid();
      case "packs":
      default:
        return this.renderPackGrid();
    }
  }

  protected renderBody(key: string): TemplateResult {
    if (this.affiliateCode) {
      return this.renderAffiliateGrid();
    }
    return html`<div
      class="mx-auto flex min-h-full w-full max-w-[96rem] flex-col lg:flex-row"
    >
      ${this.renderNav()}
      <div data-store-content class="min-w-0 flex-1">
        ${this.renderTabContent(key)}
        <div class="px-4 pb-8 pt-3 sm:px-6">
          <button
            type="button"
            data-earn-medals-footer
            class="group relative flex w-full cursor-pointer items-center gap-4 overflow-hidden rounded-2xl border border-capital/40 bg-gradient-to-r from-capital/15 via-capital/5 to-transparent px-5 py-4 text-start transition-all hover:border-capital/70 hover:from-capital/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light"
            @click=${() => this.goEarnMedals()}
          >
            <span
              class="flex size-12 shrink-0 items-center justify-center rounded-full border border-capital/50 bg-capital/15 text-capital shadow-[0_0_18px_rgba(242,182,50,0.25)] transition-transform group-hover:scale-105"
              >${shopIcon("medal", "size-7")}</span
            >
            <span
              class="min-w-0 flex-1 font-display text-lg font-bold text-capital-light"
              >${translateText("storefront.earn_medals")}</span
            >
            <span
              class="shrink-0 text-capital/70 transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
              aria-hidden="true"
              >${shopIcon("arrow", "size-6")}</span
            >
          </button>
        </div>
      </div>
    </div>`;
  }

  private renderTribeGrid(): TemplateResult {
    // The panel's `false` branch is a sign-in prompt, i.e. a logged-out
    // state; hold it back until the session is known (see authSettled).
    if (!this.authSettled) return html``;
    return html`<tribes-panel
      .userMeResponse=${this.userMeResponse}
    ></tribes-panel>`;
  }

  private renderAffiliateGrid(): TemplateResult {
    return this.renderBrowser(this.visibleGroups, {
      emptyTranslationKey: "store.no_affiliate_items",
    });
  }

  protected async onOpen(args?: Record<string, unknown>) {
    // Drain any Steam overlay approval parked before this UI existed. The
    // main process's "something arrived" nudge is contentless, so one that
    // fired with no window listening is heard by nobody and sits parked until
    // something drains it -- which makes this required on every open, not an
    // optimisation.
    void reportPendingSteamAuthorizations();
    const affiliate =
      typeof args?.affiliateCode === "string" ? args.affiliateCode : null;
    this.affiliateCode = affiliate;
    // Deep link from the inventory: `sub` picks the Skins / Flags / Crowns view.
    const sub = COSMETICS_SUB_TABS.find((tab) => tab === args?.sub);
    if (sub !== undefined) this.cosmeticsSubTab = sub;
    this.wishlist = loadWishlist();
    this.cosmetics ??= await fetchCosmetics();
    if (this.ownedSnapshot === null) this.detectNewlyOwned();
    this.selectVisible(this.groupsForTab(this.activeTab));
    // `item=<key>`: scroll to that card and highlight it.
    if (typeof args?.item === "string" && args.item !== "") {
      this.focusItem(args.item);
    }
    await this.refresh();
  }

  protected onClose(): void {
    // The store hides via CSS (inline modal), so the tiles never disconnect
    // and an open card-payment modal — portaled to <body> — would float over
    // the play page after Escape closes the store. Close it explicitly.
    for (const inline of this.querySelectorAll<InlineCheckout>(
      "inline-checkout",
    )) {
      inline.closeCardModal();
    }
    this.affiliateCode = null;
    this.openedPack = null;
    this.previewingCosmetic = null;
    this.tryOn = null;
    this.search = "";
    this.highlightKey = null;
    this.pendingScroll = false;
    this.pages.reset();
    this.selectVisible(this.groupsForTab(this.activeTab));
  }

  public async refresh() {
    this.requestUpdate();
  }
}

/** Medal packs first, then money packs, each by price. */
function packOrder(resolved: ResolvedCosmetic): number {
  const pack = resolved.cosmetic as {
    priceCents?: number;
    priceSoft?: number;
  } | null;
  if (pack?.priceCents !== undefined) return 1e9 + pack.priceCents;
  return pack?.priceSoft ?? 0;
}
