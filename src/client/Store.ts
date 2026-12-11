import type { PropertyValues, TemplateResult } from "lit";
import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { isGrantedSubscription, UserMeResponse } from "../core/ApiSchemas";
import {
  CosmeticPack,
  Cosmetics,
  Pack,
  Product,
  Subscription,
} from "../core/CosmeticSchemas";
import { packMoneyPrice } from "./CheckoutPrice";
import { BaseModal } from "./components/BaseModal";
import "./components/CosmeticCard";
import { cosmeticSelectionLabel } from "./components/CosmeticPresentation";
import { isPreviewableCosmetic } from "./components/CosmeticPreviewBubble";
import "./components/CosmeticPreviewModal";
import type { CreatorChangedDetail } from "./components/CreatorCodePanel";
import "./components/CurrencyDisplay";
import "./components/CustomCurrencyCard";
import "./components/EffectsGrid";
import type { InlineCheckout } from "./components/InlineCheckout";
import "./components/NotLoggedInWarning";
import "./components/PackContentsDialog";
import { ProgressiveList } from "./components/ProgressiveList";
import "./components/PurchaseButton";
import { alignPurchaseRows } from "./components/PurchaseButton";
import "./components/SteamEditionCard";
import "./components/StoreEditions";
import "./components/SupportCreatorDialog";
import "./components/TribesPanel";
import { modalHeader } from "./components/ui/ModalHeader";
import {
  discountedPrice,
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
  @state() private supportCreatorOpen = false;
  /** Order of the cosmetics and bundles grids, remembered between visits. */
  @state() private sort: StoreSort = savedStoreSort();
  private readonly pages = new ProgressiveList(this);

  protected modalConfig() {
    if (this.affiliateCode) {
      // Affiliate mode: hide tabs, show only items associated with the code.
      return {};
    }
    return {
      tabs: [
        { key: "packs", label: translateText("store.packs") },
        { key: "subscriptions", label: translateText("store.subscriptions") },
        { key: "editions", label: translateText("store.editions.tab") },
        { key: "bundles", label: translateText("store.bundles") },
        { key: "cosmetics", label: translateText("store.cosmetics") },
        { key: "effects", label: translateText("store.effects") },
        { key: "tribes", label: translateText("store.tribes") },
      ],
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
    if (typeof requestAnimationFrame === "undefined") return;
    this.alignFrame ??= requestAnimationFrame(() => {
      this.alignFrame = null;
      alignPurchaseRows(this);
    });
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
    this.selectVisible(this.groupsForTab(this.activeTab));
    await this.refresh();
  }

  private renderHeader(): TemplateResult {
    const currency =
      this.userMeResponse === false
        ? undefined
        : this.userMeResponse.player.currency;
    const discount = shopDiscountPercent(this.userMeResponse);
    // Undefined when signed out or when the API predates creator codes.
    const creator =
      this.userMeResponse === false
        ? undefined
        : this.userMeResponse.player.creator;
    return modalHeader({
      title: translateText("store.title"),
      onBack: () => this.close(),
      ariaLabel: translateText("common.back"),
      rightContent: html`<div class="flex items-center gap-4">
        ${discount > 0
          ? html`<span
              data-store-discount
              class="rounded-full border border-amber-300/50 bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-200"
              title=${translateText("store.subscriber_discount_info")}
              >${translateText("store.subscriber_discount", {
                percent: discount,
              })}</span
            >`
          : ""}
        ${creator !== undefined
          ? html`<button
              type="button"
              data-support-creator-button
              class="flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${creator
                ? "border-rose-300/50 bg-rose-400/15 text-rose-100 hover:bg-rose-400/25"
                : "border-white/20 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white"}"
              title=${creator
                ? translateText("creator_code.supporting", {
                    name: creator.displayName,
                    code: creator.code,
                  })
                : translateText("store.support_creator")}
              @click=${() => (this.supportCreatorOpen = true)}
            >
              <svg
                viewBox="0 0 24 24"
                class="h-4 w-4"
                fill=${creator ? "currentColor" : "none"}
                stroke="currentColor"
                stroke-width="2"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path
                  d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3.1 4.5 6.9 4.5c2.1 0 3.6 1.1 5.1 2.9 1.5-1.8 3-2.9 5.1-2.9 3.8 0 6 3.9 4.5 7.3C19.5 16.4 12 21 12 21Z"
                ></path>
              </svg>
              <span class="hidden sm:inline"
                >${creator
                  ? creator.displayName
                  : translateText("store.support_creator")}</span
              >
            </button>`
          : ""}
        ${currency
          ? html`<currency-display
              .hard=${currency.hard}
              .soft=${currency.soft}
            ></currency-display>`
          : ""}
        <not-logged-in-warning></not-logged-in-warning>
      </div>`,
    });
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
      const action = this.renderCardAction(active, userHasSubscription);
      return html`<cosmetic-card
        data-store-product
        data-cosmetic-key=${group[0].key}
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
    // Subscribers pay less in emeralds for cosmetics and bundles; emerald
    // packs and subscriptions keep their price, and medal prices never move.
    const listPriceHard = isPurchasable ? priced?.priceHard : undefined;
    const priceHard =
      listPriceHard !== undefined &&
      resolved.type !== "pack" &&
      resolved.type !== "subscription"
        ? discountedPrice(
            listPriceHard,
            shopDiscountPercent(this.userMeResponse),
          )
        : listPriceHard;
    const priceSoft = isPurchasable ? priced?.priceSoft : undefined;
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
      .onPurchaseFocus=${(item: ResolvedCosmetic) => this.activate(item)}
      .renderPurchaseAction=${(item: ResolvedCosmetic) =>
        this.renderPurchaseAction(item, false)}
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
    return html`${this.renderSortBar()}${this.renderBrowser(
      this.visibleGroups,
      {
        emptyTranslationKey: "store.no_bundles",
      },
    )}${this.openedPack && !this.previewingCosmetic
      ? // The dialog is portaled above the modal's stacking context, so a
        // preview opened from one of its items would render underneath it.
        // Yield to the preview; the dialog comes back when it closes.
        html`<pack-contents-dialog
          .pack=${this.openedPack}
          .actionContent=${this.renderCardAction(this.openedPack, false)}
          @close=${() => this.closePack()}
        ></pack-contents-dialog>`
      : ""}`;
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
    ${this.supportCreatorOpen && this.userMeResponse !== false
      ? html`<support-creator-dialog
          .creator=${this.userMeResponse.player.creator}
          @close=${() => (this.supportCreatorOpen = false)}
          @creator-changed=${(e: CustomEvent<CreatorChangedDetail>) => {
            if (this.userMeResponse === false) return;
            this.userMeResponse.player.creator = e.detail.creator;
            this.requestUpdate();
          }}
        ></support-creator-dialog>`
      : ""}`;
  }

  protected renderBody(key: string): TemplateResult {
    if (this.affiliateCode) {
      return this.renderAffiliateGrid();
    }
    switch (key as StoreTab) {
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
    this.cosmetics ??= await fetchCosmetics();
    this.selectVisible(this.groupsForTab(this.activeTab));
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
