import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import Countries from "resources/countries.json" with { type: "json" };
import { UserMeResponse } from "../core/ApiSchemas";
import { assetUrl } from "../core/AssetUrls";
import {
  Cosmetics,
  Effect,
  Flag,
  isNukeExplosionEffect,
} from "../core/CosmeticSchemas";
import {
  CROWN_KEY,
  EFFECTS_KEY,
  FLAG_KEY,
  MAX_LOADOUTS,
  PATTERN_KEY,
  USER_SETTINGS_CHANGED_EVENT,
  UserSettings,
} from "../core/game/UserSettings";
import { wearerCrest } from "../core/NationPack";
import { getUserMe } from "./Api";
import { userAuth } from "./Auth";
import "./components/baseComponents/Button";
import { BaseModal } from "./components/BaseModal";
import "./components/CosmeticCard";
import {
  cosmeticDisplayName,
  cosmeticSelectionLabel,
} from "./components/CosmeticPresentation";
import "./components/CurrencyDisplay";
import { navNotifications } from "./components/NavNotificationsController";
import { ProgressiveList } from "./components/ProgressiveList";
import {
  categoryOf,
  categoryProgress,
  COLLECTION_CATEGORIES,
  COLLECTION_SORTS,
  CollectionCategory,
  CollectionQuery,
  DEFAULT_QUERY,
  featuredItems,
  groupObtainedAt,
  isNewlyObtained,
  ItemGroup,
  newlyOwned,
  ownedGroups,
  queryGroups,
  RARITY_ORDER,
  setProgress,
  storeHashFor,
} from "./components/shop/CollectionModel";
import "./components/shop/CollectionProgress";
import {
  addOutfit,
  applyOutfit,
  canAddOutfit,
  deleteOutfit,
  outfitViews,
  renameOutfit,
} from "./components/shop/Outfits";
import "./components/shop/OutfitsRow";
import "./components/shop/RarityCard";
import { shopIcon } from "./components/shop/ShopIcons";
import "./components/shop/SupportCreatorButton";
import "./components/shop/TerritoryPreview";
import "./components/shop/UnlockReveal";
import { modalHeader } from "./components/ui/ModalHeader";
import {
  equipCosmetic,
  fetchCosmetics,
  resolveCosmetics,
  ResolvedCosmetic,
} from "./Cosmetics";
import { desktopOffline } from "./DesktopOffline";
import { withCrestPreview } from "./NationCosmetics";
import { translateText } from "./Utils";

type OwnershipState = "loading" | "guest" | "loaded" | "error";

function countryFlag(name: string, code: string): Flag {
  return {
    name,
    url: assetUrl(`/flags/${code}.svg`),
    product: null,
    rarity: "common",
    affiliateCode: null,
  };
}

/**
 * The player's owned cosmetics, grouped into equip categories.
 */
@customElement("inventory-modal")
export class InventoryModal extends BaseModal {
  protected routerName = "inventory";

  @state() private search = "";
  @state() private isLoading = false;
  @state() private loadFailed = false;
  @state() private ownershipState: OwnershipState = "loading";
  @state() private query: CollectionQuery = DEFAULT_QUERY;
  @state() private hovered: ResolvedCosmetic | null = null;
  @state() private reveals: ResolvedCosmetic[] = [];

  private cosmetics: Cosmetics | null = null;
  private userSettings: UserSettings = new UserSettings();
  private userMeResponse: UserMeResponse | false = false;
  private catalogLoad: Promise<Cosmetics | null> | null = null;
  private inventoryLoadId = 0;
  private ownershipLoadId = 0;
  private resolvedCache:
    | {
        cosmetics: Cosmetics | null;
        userMeResponse: UserMeResponse | false;
        items: ResolvedCosmetic[];
      }
    | undefined;
  private readonly countryFlagTiles = Countries.filter(
    (country) => country.code !== "xx" && country.restricted !== true,
  ).map<ResolvedCosmetic>((country) => ({
    type: "flag",
    cosmetic: countryFlag(country.name, country.code),
    colorPalette: null,
    relationship: "owned",
    key: `country:${country.code}`,
  }));
  protected modalConfig() {
    return {
      hideTabs: true,
      tabs: [
        { key: "skins", label: translateText("store.patterns") },
        { key: "flags", label: translateText("store.flags") },
        { key: "crowns", label: translateText("store.crowns") },
        { key: "effects", label: translateText("store.effects") },
        { key: "sets", label: translateText("shop.sets") },
      ],
    };
  }

  private readonly pages = new ProgressiveList(this);

  private _onCosmeticSelected = () => this.updateFromSettings();

  private _onUserMe = (event: Event) => {
    void this.onUserMe((event as CustomEvent<UserMeResponse | false>).detail);
  };

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener("userMeResponse", this._onUserMe);
    window.addEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${PATTERN_KEY}`,
      this._onCosmeticSelected,
    );
    window.addEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${FLAG_KEY}`,
      this._onCosmeticSelected,
    );
    window.addEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${CROWN_KEY}`,
      this._onCosmeticSelected,
    );
    window.addEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${EFFECTS_KEY}`,
      this._onCosmeticSelected,
    );
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener("userMeResponse", this._onUserMe);
    window.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${PATTERN_KEY}`,
      this._onCosmeticSelected,
    );
    window.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${FLAG_KEY}`,
      this._onCosmeticSelected,
    );
    window.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${CROWN_KEY}`,
      this._onCosmeticSelected,
    );
    window.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${EFFECTS_KEY}`,
      this._onCosmeticSelected,
    );
  }

  private updateFromSettings(): void {
    this.requestUpdate();
  }

  private async loadOwnership(
    userMeResponse?: UserMeResponse | false,
  ): Promise<void> {
    const loadId = ++this.ownershipLoadId;
    if (userMeResponse !== undefined && userMeResponse !== false) {
      this.userMeResponse = userMeResponse;
      this.ownershipState = "loaded";
      return;
    }

    try {
      const auth = await userAuth();
      if (loadId !== this.ownershipLoadId) return;
      if (auth === false) {
        // Offline in the Steam app: the inventory the online game last saw.
        const offline = desktopOffline() !== null ? await getUserMe() : false;
        if (loadId !== this.ownershipLoadId) return;
        this.userMeResponse = offline;
        this.ownershipState = offline === false ? "guest" : "loaded";
        return;
      }

      const response = userMeResponse === false ? false : await getUserMe();
      if (loadId !== this.ownershipLoadId) return;
      if (response === false) {
        this.userMeResponse = false;
        this.ownershipState = "error";
        return;
      }

      this.userMeResponse = response;
      this.ownershipState = "loaded";
    } catch {
      if (loadId !== this.ownershipLoadId) return;
      this.userMeResponse = false;
      this.ownershipState = "error";
    }
  }

  private loadCatalog(): Promise<Cosmetics | null> {
    if (this.catalogLoad !== null) return this.catalogLoad;
    const request = fetchCosmetics();
    const guarded = request.finally(() => {
      if (this.catalogLoad === guarded) this.catalogLoad = null;
    });
    this.catalogLoad = guarded;
    return guarded;
  }

  private async loadInventory(
    userMeResponse?: UserMeResponse | false,
  ): Promise<void> {
    const loadId = ++this.inventoryLoadId;
    this.isLoading = true;
    this.loadFailed = false;
    this.ownershipState = "loading";
    try {
      const [cosmetics] = await Promise.all([
        this.loadCatalog(),
        this.loadOwnership(userMeResponse),
      ]);
      if (loadId !== this.inventoryLoadId) return;
      this.cosmetics = cosmetics;
      this.loadFailed = cosmetics === null;
    } catch {
      if (loadId !== this.inventoryLoadId) return;
      this.cosmetics = null;
      this.loadFailed = true;
      if (this.ownershipState === "loading") this.ownershipState = "error";
    } finally {
      if (loadId === this.inventoryLoadId) {
        this.isLoading = false;
        this.updateFromSettings();
      }
    }
  }

  async onUserMe(userMeResponse: UserMeResponse | false) {
    await this.loadInventory(userMeResponse);
  }

  private resolvedItems(): ResolvedCosmetic[] {
    if (
      this.resolvedCache?.cosmetics === this.cosmetics &&
      this.resolvedCache.userMeResponse === this.userMeResponse
    ) {
      return this.resolvedCache.items;
    }
    // Items that carry the clan crest are shown with the player's.
    const wearer = this.userMeResponse
      ? wearerCrest(this.userMeResponse.player.clans, null)
      : null;
    const items = resolveCosmetics(
      this.cosmetics,
      this.userMeResponse,
      null,
    ).map((item) => withCrestPreview(item, wearer));
    this.resolvedCache = {
      cosmetics: this.cosmetics,
      userMeResponse: this.userMeResponse,
      items,
    };
    return items;
  }

  private equippedSkin(): ResolvedCosmetic | null {
    const items = this.resolvedItems();
    const skinName = this.userSettings.getSelectedSkinName();
    if (skinName !== null) {
      return (
        items.find(
          (item) => item.type === "skin" && item.cosmetic?.name === skinName,
        ) ?? null
      );
    }
    const pattern = this.userSettings.getSelectedPatternName(this.cosmetics);
    if (pattern === null) return null;
    return (
      items.find(
        (item) =>
          item.type === "pattern" &&
          item.cosmetic?.name === pattern.name &&
          (item.colorPalette?.name ?? null) ===
            (pattern.colorPalette?.name ?? null),
      ) ?? null
    );
  }

  private equippedFlag(): ResolvedCosmetic | null {
    const selectedFlag = this.userSettings.getFlag();
    if (selectedFlag === null) return null;
    return (
      this.resolvedItems().find(
        (item) => item.type === "flag" && item.key === selectedFlag,
      ) ??
      this.countryFlagTiles.find((item) => item.key === selectedFlag) ??
      null
    );
  }

  private equippedCrown(): ResolvedCosmetic | null {
    const selectedCrown = this.userSettings.getSelectedCrownName();
    if (selectedCrown === null) return null;
    return (
      this.resolvedItems().find(
        (item) =>
          item.type === "crown" && item.cosmetic?.name === selectedCrown,
      ) ?? null
    );
  }

  private effectSlotFor(item: ResolvedCosmetic): string | null {
    if (item.type !== "effect" || item.cosmetic === null) return null;
    const effect = item.cosmetic as Effect;
    if (isNukeExplosionEffect(effect)) return effect.attributes.nukeType;
    return item.effectType ?? null;
  }

  private equippedEffects(): ResolvedCosmetic[] {
    const selected = this.userSettings.getSelectedEffects();
    return this.resolvedItems().filter(
      (item) =>
        item.type === "effect" &&
        item.cosmetic !== null &&
        this.effectSlotFor(item) !== null &&
        selected[this.effectSlotFor(item)!] === item.cosmetic.name,
    );
  }

  // ---- equipped state -------------------------------------------------

  private equippedKeys(category: CollectionCategory): Set<string> {
    switch (category) {
      case "skins":
        return new Set([this.equippedSkin()?.key ?? ""]);
      case "flags":
        return new Set([this.equippedFlag()?.key ?? ""]);
      case "crowns":
        return new Set([this.equippedCrown()?.key ?? ""]);
      case "effects":
        return new Set(this.equippedEffects().map((item) => item.key));
      default:
        return new Set();
    }
  }

  private hasEquippedCosmetic(): boolean {
    const current = this.userSettings.captureLoadout("");
    return (
      current.pattern !== null ||
      current.flag !== null ||
      current.crown !== null ||
      Object.keys(current.effects).length > 0
    );
  }

  private playerName(): string {
    try {
      return localStorage.getItem("username") ?? translateText("shop.you");
    } catch {
      return translateText("shop.you");
    }
  }

  /** The worn look, with the hovered card swapped into its slot. */
  private look() {
    let skin = this.equippedSkin();
    let flag = this.equippedFlag();
    let crown = this.equippedCrown();
    let effects = this.equippedEffects();
    const hovered = this.hovered;
    if (hovered !== null) {
      switch (categoryOf(hovered)) {
        case "skins":
          skin = hovered;
          break;
        case "flags":
          flag = hovered;
          break;
        case "crowns":
          crown = hovered;
          break;
        case "effects":
          effects = [
            ...effects.filter(
              (e) => this.effectSlotFor(e) !== this.effectSlotFor(hovered),
            ),
            hovered,
          ];
          break;
      }
    }
    return { skin, flag, crown, effects, previewing: hovered !== null };
  }

  // ---- collection data ------------------------------------------------

  private groupsFor(category: CollectionCategory): ItemGroup[] {
    return ownedGroups(this.resolvedItems(), category);
  }

  private nameOf = (item: ResolvedCosmetic) => cosmeticDisplayName(item);

  /** When each owned item was obtained, as the server sends it (may be empty). */
  private flareDates(): Readonly<Record<string, number>> | undefined {
    return this.userMeResponse === false
      ? undefined
      : this.userMeResponse.player.flareDates;
  }

  private visibleGroups(category: CollectionCategory): ItemGroup[] {
    const keys = this.equippedKeys(category);
    const context = {
      isEquipped: (group: ItemGroup) => group.some((i) => keys.has(i.key)),
      nameOf: this.nameOf,
      obtainedAt: (group: ItemGroup) =>
        groupObtainedAt(group, this.flareDates()),
    };
    const result = queryGroups(this.groupsFor(category), this.query, context);
    if (category !== "flags") return result;
    // Country flags are everyone's: listed after the collectible ones, A to Z.
    const countries = queryGroups(
      this.countryFlagTiles.map((tile): ItemGroup => [tile]),
      { ...this.query, sort: "name" },
      context,
    );
    return [...result, ...countries];
  }

  private totalOwned(): number {
    return (["skins", "flags", "crowns", "effects"] as const).reduce(
      (sum, category) => sum + this.groupsFor(category).length,
      0,
    );
  }

  // ---- actions --------------------------------------------------------

  private openStore(hash: string) {
    this.close();
    window.location.hash = hash;
  }

  private openStoreFor(key: string) {
    const item = this.resolvedItems().find((r) => r.key === key);
    this.openStore(item ? storeHashFor(item) : "modal=store&tab=cosmetics");
  }

  private isWorn(item: ResolvedCosmetic): boolean {
    const category = categoryOf(item);
    return category !== null && this.equippedKeys(category).has(item.key);
  }

  /** One click wears the item; a click on the worn one takes it off. */
  private toggleEquip(item: ResolvedCosmetic) {
    if (item.cosmetic === null) return;
    if (this.isWorn(item)) {
      this.unequip(item);
    } else {
      this.equipVariant(item);
      return;
    }
    this.updateFromSettings();
  }

  private unequip(item: ResolvedCosmetic) {
    switch (categoryOf(item)) {
      case "skins":
        this.userSettings.setSelectedPatternName(undefined);
        break;
      case "flags":
        this.userSettings.clearFlag(true);
        break;
      case "crowns":
        this.userSettings.setSelectedCrownName(undefined);
        break;
      case "effects": {
        const slot = this.effectSlotFor(item);
        if (slot !== null) {
          this.userSettings.setSelectedEffectName(slot, undefined);
        }
        break;
      }
    }
    this.showMessage(
      translateText("shop.unequipped", { name: cosmeticDisplayName(item) }),
    );
  }

  private equipVariant(item: ResolvedCosmetic) {
    equipCosmetic(item, this.userSettings);
    this.showMessage(
      translateText("inventory.selected_cosmetic", {
        name: cosmeticSelectionLabel(item),
      }),
    );
    this.updateFromSettings();
  }

  private applyLoadout(name: string) {
    if (!applyOutfit(this.userSettings, name)) return;
    this.showMessage(translateText("inventory.loadout_applied", { name }));
    this.updateFromSettings();
  }

  private addLoadout() {
    const added = addOutfit(this.userSettings);
    this.showMessage(
      added === null
        ? translateText("inventory.loadout_limit", { count: MAX_LOADOUTS })
        : translateText("inventory.loadout_saved", { name: added }),
    );
    this.updateFromSettings();
  }

  private deleteLoadout(name: string) {
    deleteOutfit(this.userSettings, name);
    this.showMessage(translateText("inventory.loadout_deleted", { name }));
    this.updateFromSettings();
  }

  private renameLoadout(from: string, to: string) {
    if (renameOutfit(this.userSettings, from, to)) {
      this.showMessage(
        translateText("inventory.loadout_saved", { name: to.trim() }),
      );
    }
    this.updateFromSettings();
  }

  private unequipAll() {
    this.userSettings.unequipAll();
    this.showMessage(translateText("inventory.unequipped_all"));
    this.updateFromSettings();
  }

  private setQuery(patch: Partial<CollectionQuery>) {
    this.query = { ...this.query, ...patch };
  }

  private toggleRarity(rarity: string) {
    const next = new Set(this.query.rarities);
    if (next.has(rarity)) next.delete(rarity);
    else next.add(rarity);
    this.setQuery({ rarities: next });
  }

  // ---- reveals of newly owned items ----------------------------------

  private static readonly SEEN_KEY = "inventory.seenOwned";

  private checkNewItems() {
    if (this.userMeResponse === false) return;
    const owned = (["skins", "flags", "crowns", "effects"] as const).flatMap(
      (category) =>
        this.groupsFor(category).flatMap((g) => g.map((i) => i.key)),
    );
    let previous: string[] | null = null;
    try {
      const raw = localStorage.getItem(InventoryModal.SEEN_KEY);
      if (raw !== null) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) previous = parsed.map(String);
      }
      localStorage.setItem(InventoryModal.SEEN_KEY, JSON.stringify(owned));
    } catch {
      return;
    }
    const fresh = new Set(newlyOwned(previous, owned));
    const items = this.resolvedItems()
      .filter((i) => fresh.has(i.key))
      .slice(0, 3);
    if (items.length > 0) this.reveals = [...this.reveals, ...items];
  }

  // ---- rendering ------------------------------------------------------

  protected renderHeaderSlot() {
    const isLoggedIn = this.userMeResponse !== false;
    const currency =
      this.userMeResponse === false
        ? undefined
        : this.userMeResponse.player.currency;
    return html`
      <div class="relative flex shrink-0 flex-col">
        ${modalHeader({
          title: translateText("inventory.title"),
          onBack: () => this.close(),
          ariaLabel: translateText("common.back"),
          rightContent: html`<div
            class="flex flex-wrap items-center justify-end gap-2"
          >
            ${currency
              ? html`<currency-display
                  .hard=${currency.hard}
                  .soft=${currency.soft}
                ></currency-display>`
              : nothing}
            <support-creator-button
              class="no-crazygames"
              .userMe=${this.userMeResponse}
              @creator-changed=${() => this.requestUpdate()}
            ></support-creator-button>
            <o-button
              data-inventory-header-action
              class="no-crazygames"
              variant=${isLoggedIn ? "primary" : "danger"}
              size="sm"
              .translationKey=${isLoggedIn
                ? "main.store"
                : "common.not_logged_in"}
              @click=${() => {
                if (isLoggedIn) {
                  this.openStore("modal=store&tab=cosmetics");
                } else {
                  window.showPage?.("page-account");
                }
              }}
            ></o-button>
          </div>`,
        })}
      </div>
      ${this.reveals.length > 0
        ? html`<unlock-reveal
            .resolved=${this.reveals[0]}
            @unlock-equip=${(event: CustomEvent<ResolvedCosmetic>) => {
              this.equipVariant(event.detail);
              this.reveals = this.reveals.slice(1);
            }}
            @unlock-close=${() => (this.reveals = this.reveals.slice(1))}
          ></unlock-reveal>`
        : nothing}
    `;
  }

  private renderTabs(active: CollectionCategory) {
    const labels: Record<CollectionCategory, string> = {
      skins: translateText("store.patterns"),
      flags: translateText("store.flags"),
      crowns: translateText("store.crowns"),
      effects: translateText("store.effects"),
      sets: translateText("shop.sets"),
    };
    return html`<div
      role="tablist"
      aria-label=${translateText("inventory.title")}
      class="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
      @keydown=${(event: KeyboardEvent) => {
        const delta =
          event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (delta === 0) return;
        const index = COLLECTION_CATEGORIES.indexOf(active);
        const next =
          COLLECTION_CATEGORIES[
            (index + delta + COLLECTION_CATEGORIES.length) %
              COLLECTION_CATEGORIES.length
          ];
        this.setActiveTab(next);
        event.preventDefault();
      }}
    >
      ${COLLECTION_CATEGORIES.map((category) => {
        const selected = category === active;
        const count =
          category === "sets"
            ? setProgress(this.resolvedItems(), this.userMeResponse).length
            : this.groupsFor(category).length;
        return html`<button
          type="button"
          role="tab"
          data-inventory-tab=${category}
          aria-selected=${selected ? "true" : "false"}
          tabindex=${selected ? "0" : "-1"}
          class="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 font-display text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light ${selected
            ? "border-emerald-400/70 bg-emerald-500/15 text-white"
            : "border-white/10 bg-white/5 text-white/65 hover:bg-white/10 hover:text-white"}"
          @click=${() => this.setActiveTab(category)}
        >
          <span class=${selected ? "text-capital-light" : ""}
            >${shopIcon(category, "size-5")}</span
          >
          ${labels[category]}
          <span
            data-tab-count
            class="rounded-full bg-black/40 px-2 py-0.5 text-xs font-semibold ${selected
              ? "text-emerald-200"
              : "text-white/60"}"
            >${count}</span
          >
        </button>`;
      })}
    </div>`;
  }

  private renderToolbar() {
    const q = this.query;
    const chip =
      "inline-flex h-9 cursor-pointer items-center rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-capital-light";
    return html`<div data-inventory-toolbar class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <label class="relative min-w-0 flex-1 basis-48">
          <span
            class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/40"
            >${shopIcon("search", "size-4")}</span
          >
          <input
            data-inventory-search
            type="search"
            class="h-10 w-full rounded-lg border border-white/12 bg-black/40 pl-9 pr-3 text-sm text-white outline-none transition-colors placeholder:text-white/35 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/40"
            placeholder=${translateText("cosmetics.search")}
            aria-label=${translateText("cosmetics.search")}
            .value=${q.search}
            @input=${(e: Event) =>
              this.setQuery({ search: (e.target as HTMLInputElement).value })}
          />
        </label>
        <label
          class="inline-flex items-center gap-2 text-xs font-semibold text-white/60"
        >
          ${translateText("shop.sort_label")}
          <select
            data-inventory-sort
            class="h-10 rounded-lg border border-white/12 bg-black/50 px-2 text-sm text-white outline-none focus:border-emerald-500"
            @change=${(e: Event) =>
              this.setQuery({
                sort: (e.target as HTMLSelectElement)
                  .value as CollectionQuery["sort"],
              })}
          >
            ${COLLECTION_SORTS.map(
              (sort) =>
                html`<option value=${sort} ?selected=${q.sort === sort}>
                  ${translateText(`shop.sort_${sort}`)}
                </option>`,
            )}
          </select>
        </label>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        ${RARITY_ORDER.map((rarity) => {
          const on = q.rarities.has(rarity);
          return html`<button
            type="button"
            data-filter-rarity=${rarity}
            aria-pressed=${on ? "true" : "false"}
            class="${chip} ${on
              ? "border-capital/70 bg-capital/15 text-capital-light"
              : "border-white/12 bg-white/5 text-white/70 hover:bg-white/10"}"
            @click=${() => this.toggleRarity(rarity)}
          >
            ${translateText(`cosmetics.${rarity}`)}
          </button>`;
        })}
        <button
          type="button"
          data-filter-equipped
          aria-pressed=${q.equippedOnly ? "true" : "false"}
          class="${chip} ${q.equippedOnly
            ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-200"
            : "border-white/12 bg-white/5 text-white/70 hover:bg-white/10"}"
          @click=${() => this.setQuery({ equippedOnly: !q.equippedOnly })}
        >
          ${translateText("shop.equipped_only")}
        </button>
      </div>
    </div>`;
  }

  private renderCard(group: ItemGroup, category: CollectionCategory) {
    const keys = this.equippedKeys(category);
    const worn = group.find((i) => keys.has(i.key));
    const active = worn ?? group[0];
    const obtainedAt = groupObtainedAt(group, this.flareDates());
    return html`<rarity-card
      .resolved=${active}
      .variants=${group}
      .activeVariantKey=${active.key}
      .obtainedAt=${obtainedAt}
      .isNew=${isNewlyObtained(obtainedAt)}
      .equipped=${worn !== undefined}
      .onActivate=${(item: ResolvedCosmetic) => this.toggleEquip(item)}
      .onVariantActivate=${(item: ResolvedCosmetic) => this.equipVariant(item)}
      @mouseenter=${() => (this.hovered = active)}
      @mouseleave=${() => (this.hovered = null)}
      @focusin=${() => (this.hovered = active)}
      @focusout=${() => (this.hovered = null)}
    ></rarity-card>`;
  }

  private renderCategoryProgress(category: CollectionCategory) {
    const { progress, missing } = categoryProgress(
      this.resolvedItems(),
      category,
    );
    if (progress.total === 0) return nothing;
    return html`<div
      data-inventory-progress=${category}
      class="rounded-xl border border-white/10 bg-black/25 p-3"
    >
      <collection-progress
        .heading=${translateText("shop.collection")}
        .owned=${progress.owned}
        .total=${progress.total}
        .missing=${missing.map((group) => ({
          key: group[0].key,
          label: cosmeticDisplayName(group[0]),
          rarity: group[0].cosmetic?.rarity,
        }))}
        .onMissingActivate=${(key: string) => this.openStoreFor(key)}
      ></collection-progress>
    </div>`;
  }

  private renderSets() {
    const sets = setProgress(this.resolvedItems(), this.userMeResponse);
    if (sets.length === 0) {
      return html`<p
        data-inventory-empty="sets"
        class="rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-white/60"
      >
        ${translateText("shop.sets_empty")}
      </p>`;
    }
    return html`<div class="flex flex-col gap-3">
      ${sets.map(
        (set) =>
          html`<section
            data-inventory-set=${set.pack.key}
            class="rounded-xl border border-white/10 bg-black/25 p-3"
          >
            <collection-progress
              .heading=${cosmeticDisplayName(set.pack)}
              .owned=${set.progress.owned}
              .total=${set.progress.total}
              .maxChips=${8}
              .missing=${set.missing.map((piece) => ({
                key: piece.key,
                label: cosmeticDisplayName(piece),
                rarity: piece.cosmetic?.rarity,
              }))}
              .onMissingActivate=${(key: string) => this.openStoreFor(key)}
            ></collection-progress>
          </section>`,
      )}
    </div>`;
  }

  private renderEmptyCollection() {
    const signedIn = this.userMeResponse !== false;
    const featured = featuredItems(this.resolvedItems());
    return html`<div
      data-inventory-empty="collection"
      class="rounded-2xl border border-white/10 bg-gradient-to-b from-emerald-500/10 to-transparent p-5 text-center sm:p-8"
    >
      <span class="mx-auto mb-2 block w-fit text-capital-light"
        >${shopIcon("sets", "size-10")}</span
      >
      <h2 class="font-display text-xl font-bold text-white">
        ${translateText("shop.empty_title")}
      </h2>
      <p class="mx-auto mt-1 max-w-md text-sm text-white/65">
        ${signedIn
          ? translateText("shop.empty_body")
          : translateText("shop.empty_signed_out")}
      </p>
      <button
        type="button"
        data-inventory-empty-cta
        class="mt-4 inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-brand px-5 font-display text-sm font-bold text-white transition-colors hover:bg-brand-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light"
        @click=${() =>
          signedIn
            ? this.openStore("modal=store&tab=cosmetics")
            : window.showPage?.("page-account")}
      >
        ${shopIcon("store", "size-5")}
        ${signedIn
          ? translateText("shop.go_store")
          : translateText("shop.sign_in")}
      </button>
      ${featured.length > 0
        ? html`<div class="mt-6 text-left">
            <p
              class="mb-2 text-center text-xs font-semibold uppercase tracking-widest text-white/50"
            >
              ${translateText("shop.featured")}
            </p>
            <div
              data-inventory-featured
              class="mx-auto grid max-w-xl grid-cols-3 gap-3"
            >
              ${featured.map(
                (item) =>
                  html`<rarity-card
                    .resolved=${item}
                    .locked=${true}
                    .onActivate=${(r: ResolvedCosmetic) =>
                      this.openStoreFor(r.key)}
                  ></rarity-card>`,
              )}
            </div>
          </div>`
        : nothing}
    </div>`;
  }

  private renderGrid(category: CollectionCategory) {
    if (category === "sets") return this.renderSets();
    const groups = this.visibleGroups(category);
    const ownedCount = this.groupsFor(category).length;
    const signature = JSON.stringify([
      category,
      this.query.search,
      this.query.sort,
      this.query.equippedOnly,
      [...this.query.rarities],
    ]);
    const page = this.pages.page("inventory-grid", signature, groups);
    const filtered =
      this.query.search !== "" ||
      this.query.rarities.size > 0 ||
      this.query.equippedOnly;
    const clearing = filtered && ownedCount > 0;
    return html`
      ${groups.length === 0
        ? html`<div
            data-inventory-no-match
            class="rounded-xl border border-dashed border-white/15 p-6 text-center"
          >
            <p class="text-sm text-white/65">
              ${clearing
                ? translateText("shop.no_match")
                : translateText(
                    category === "skins" || category === "crowns"
                      ? `inventory.no_owned_${category}`
                      : "shop.category_empty",
                  )}
            </p>
            <button
              type="button"
              data-inventory-clear-filters
              class="mt-3 cursor-pointer rounded-md border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-capital-light"
              @click=${() =>
                clearing
                  ? (this.query = DEFAULT_QUERY)
                  : this.openStore("modal=store&tab=cosmetics")}
            >
              ${clearing
                ? translateText("shop.clear_filters")
                : translateText("shop.go_store")}
            </button>
          </div>`
        : nothing}
      <div
        data-inventory-grid=${category}
        class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
      >
        ${page.items.map((group) => this.renderCard(group, category))}
        ${page.more}
      </div>
      ${ownedCount > 0 && ownedCount < 3 && !filtered
        ? html`<div
            data-inventory-low
            class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 p-3"
          >
            <p class="text-sm text-white/70">
              ${translateText("shop.low_stock", { count: ownedCount })}
            </p>
            <button
              type="button"
              class="cursor-pointer rounded-md bg-brand px-3 py-1.5 text-sm font-bold text-white hover:bg-brand-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-capital-light"
              @click=${() => this.openStore("modal=store&tab=cosmetics")}
            >
              ${translateText("shop.go_store")}
            </button>
          </div>`
        : nothing}
    `;
  }

  protected renderBody(tab: string) {
    // BaseModal renders the body even while closed, and this one is always
    // mounted: skip building a grid no one can see from the main menu.
    if (!this.isModalOpen) return html``;
    if (this.isLoading || this.ownershipState === "loading") {
      return html`<div data-inventory-state="loading" aria-busy="true">
        <span class="sr-only">${translateText("inventory.loading")}</span>
        <div
          data-inventory-skeleton="grid"
          class="mx-auto grid max-w-7xl grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-4"
        >
          ${Array.from(
            { length: 8 },
            () =>
              html`<div
                class="aspect-[3/4] animate-pulse rounded-xl bg-white/5"
              ></div>`,
          )}
        </div>
      </div>`;
    }
    if (this.loadFailed || this.ownershipState === "error") {
      return html`<div
        data-inventory-state="error"
        class="flex flex-col items-center gap-4 p-8 text-center text-red-300"
      >
        <p>${translateText("inventory.load_failed")}</p>
        <button
          type="button"
          data-inventory-retry
          ?disabled=${this.isLoading}
          class="rounded-lg bg-emerald-600 px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
          @click=${(event: Event) => {
            if (this.isLoading) return;
            (event.currentTarget as HTMLButtonElement).disabled = true;
            void this.loadInventory();
          }}
        >
          ${translateText("inventory.retry")}
        </button>
      </div>`;
    }
    const category = (
      COLLECTION_CATEGORIES.includes(tab as CollectionCategory) ? tab : "skins"
    ) as CollectionCategory;
    const look = this.look();
    const name = this.playerName();
    const empty = this.totalOwned() === 0;
    const overall = (["skins", "flags", "crowns", "effects"] as const).map(
      (c) => categoryProgress(this.resolvedItems(), c).progress,
    );
    const overallOwned = overall.reduce((s, p) => s + p.owned, 0);
    const overallTotal = overall.reduce((s, p) => s + p.total, 0);
    return html`<div
      data-inventory-root
      class="mx-auto w-full max-w-7xl px-3 pb-10 pt-4 sm:px-5"
    >
      <div
        class="mb-4 rounded-2xl border border-white/10 bg-surface/80 p-3 lg:hidden"
      >
        <territory-preview
          compact
          .skin=${look.skin}
          .flag=${look.flag}
          .crown=${look.crown}
          .effects=${look.effects}
          .previewing=${look.previewing}
          .playerName=${name}
        ></territory-preview>
      </div>
      <div class="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside class="hidden lg:block">
          <div
            class="sticky top-4 flex flex-col gap-4 rounded-2xl border border-white/10 bg-surface/80 p-4"
          >
            <territory-preview
              .skin=${look.skin}
              .flag=${look.flag}
              .crown=${look.crown}
              .effects=${look.effects}
              .previewing=${look.previewing}
              .playerName=${name}
            ></territory-preview>
            ${overallTotal > 0
              ? html`<collection-progress
                  data-inventory-overall
                  .heading=${translateText("shop.total_collected")}
                  .owned=${overallOwned}
                  .total=${overallTotal}
                ></collection-progress>`
              : nothing}
          </div>
        </aside>
        <div class="flex min-w-0 flex-col gap-4">
          ${this.userMeResponse === false
            ? html`<div
                data-inventory-signin
                class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-capital/40 bg-capital/10 p-3 text-sm text-white/85"
              >
                ${translateText("shop.empty_signed_out")}
                <button
                  type="button"
                  class="cursor-pointer rounded-md bg-brand px-3 py-1.5 font-bold text-white hover:bg-brand-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-capital-light"
                  @click=${() => window.showPage?.("page-account")}
                >
                  ${translateText("shop.sign_in")}
                </button>
              </div>`
            : nothing}
          ${empty && this.userMeResponse !== false
            ? this.renderEmptyCollection()
            : html`
                <div class="rounded-2xl border border-white/10 bg-black/25 p-3">
                  <outfits-row
                    .outfits=${outfitViews(
                      this.userSettings,
                      this.resolvedItems(),
                    )}
                    .canAdd=${canAddOutfit(this.userSettings)}
                    .canUnequip=${this.hasEquippedCosmetic()}
                    .onApply=${(n: string) => this.applyLoadout(n)}
                    .onAdd=${() => this.addLoadout()}
                    .onDelete=${(n: string) => this.deleteLoadout(n)}
                    .onRename=${(a: string, b: string) =>
                      this.renameLoadout(a, b)}
                    .onUnequipAll=${() => this.unequipAll()}
                  ></outfits-row>
                </div>
                ${this.renderTabs(category)}
                ${category === "sets"
                  ? nothing
                  : this.renderCategoryProgress(category)}
                ${category === "sets" ? nothing : this.renderToolbar()}
                ${this.renderGrid(category)}
              `}
        </div>
      </div>
    </div>`;
  }

  public open(args?: Record<string, unknown>): void {
    const tabs = this.modalConfig().tabs ?? [];
    const requestedTab =
      typeof args?.tab === "string" && tabs.some((tab) => tab.key === args.tab)
        ? args.tab
        : null;
    const tab = requestedTab ?? (this.activeTab || tabs[0]?.key);
    super.open({ ...args, ...(tab ? { tab } : {}) });
  }

  protected async onOpen(): Promise<void> {
    navNotifications.onInventoryOpened();
    if (
      this.ownershipState === "loading" ||
      (this.cosmetics === null && !this.loadFailed)
    ) {
      await this.loadInventory();
      this.checkNewItems();
      return;
    }
    this.checkNewItems();
    this.updateFromSettings();
  }

  protected onClose(): void {
    this.query = DEFAULT_QUERY;
    this.hovered = null;
    this.reveals = [];
    this.pages.reset();
  }

  // A search typed for skins rarely matches flags: start each tab clean.
  protected onTabEnter(_key: string): void {
    this.query = DEFAULT_QUERY;
  }

  private showMessage(message: string) {
    window.dispatchEvent(
      new CustomEvent("show-message", {
        detail: { message, duration: 2000 },
      }),
    );
  }

  public async refresh() {
    this.requestUpdate();
  }
}
