import { html, LitElement, nothing, TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";
import { ResolvedCosmetic, translateCosmetic } from "../../Cosmetics";
import { currentLanguage, translateText } from "../../Utils";
import {
  cosmeticDisplayName,
  cosmeticRarity,
  cosmeticRarityLabel,
} from "../CosmeticPresentation";
import "../CosmeticPreview";
import { shopIcon } from "./ShopIcons";

/**
 * <rarity-card>: a cosmetic as a collectible card. Shared by the inventory and
 * the store.
 *
 * Properties
 * - `resolved`          the item (a ResolvedCosmetic). Required.
 * - `variants`          colour variants of the same item; `activeVariantKey`
 *                       picks the shown one and `onVariantActivate` receives a
 *                       tapped swatch.
 * - `owned`             the player owns it (default: relationship "owned").
 * - `equipped`          worn now: emerald badge, ring, `aria-pressed`.
 * - `locked`            show it dimmed with a lock (a missing item).
 * - `interactive`       false makes the card a plain tile (no button).
 * - `hideNotOwned`      drops the "Not owned" badge (a store shelf is all
 *                       things the player does not own yet, so it is noise).
 * - `onActivate`        called with the shown item on click, Enter or Space.
 * - `priceContent`      a template for the price line. The store fills it; the
 *                       inventory leaves it empty.
 * - `actionContent`     a template under the card, e.g. a buy or equip button.
 *
 * Look: every card is the same dark plate; rarity shows as the border and
 * glow. Common stays quiet, uncommon/rare get a coloured edge, epic adds a
 * shimmer on hover, legendary a gold frame with a slow glow. Hover lifts the
 * card, keyboard focus draws a gold ring. Reduced motion removes the lift and
 * all animation (the global rule in styles.css plus the guards below), and
 * high contrast swaps glows for solid borders.
 */
const STYLE_ID = "rarity-card-styles";
if (typeof document !== "undefined" && !document.getElementById(STYLE_ID)) {
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    @keyframes rarity-card-glow {
      0%, 100% { box-shadow: 0 0 0 1px var(--rc), 0 10px 28px -14px var(--rc); }
      50% { box-shadow: 0 0 0 1px var(--rc), 0 14px 36px -10px var(--rc); }
    }
    @keyframes rarity-card-shimmer {
      from { transform: translateX(-120%) skewX(-15deg); }
      to { transform: translateX(260%) skewX(-15deg); }
    }
    rarity-card { display: block; height: 100%; }
    /* Same-height cards in a row: the art and name stay on top, the price and
       the buttons sit at the bottom whatever the card holds in between. */
    [data-rarity-card] [data-rarity-main] { flex: 1 1 auto; }
    [data-rarity-card] [data-rarity-price] { margin-top: auto; }
    [data-rarity-card] {
      --rc: rgba(255,255,255,0.22);
      --rc-soft: rgba(255,255,255,0.05);
      position: relative;
      display: flex;
      height: 100%;
      flex-direction: column;
      overflow: hidden;
      border-radius: 0.9rem;
      border: 1px solid var(--rc);
      background:
        radial-gradient(120% 70% at 50% 0%, var(--rc-soft), transparent 70%),
        linear-gradient(180deg, #11221c 0%, #0a1512 100%);
      transition: transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease;
    }
    [data-rarity-card][data-rarity="uncommon"] { --rc: rgba(74,222,128,0.55); --rc-soft: rgba(74,222,128,0.10); }
    [data-rarity-card][data-rarity="rare"] { --rc: rgba(56,189,248,0.65); --rc-soft: rgba(56,189,248,0.14); box-shadow: 0 8px 24px -16px var(--rc); }
    [data-rarity-card][data-rarity="epic"] { --rc: rgba(167,139,250,0.75); --rc-soft: rgba(167,139,250,0.18); box-shadow: 0 10px 28px -14px var(--rc); }
    [data-rarity-card][data-rarity="legendary"] {
      --rc: rgba(245,176,45,0.9); --rc-soft: rgba(245,176,45,0.2);
      animation: rarity-card-glow 3.2s ease-in-out infinite;
    }
    [data-rarity-card]:hover { animation: none; transform: translateY(-3px); border-color: var(--rc); box-shadow: 0 16px 32px -16px var(--rc); }
    [data-rarity-card]:has(:focus-visible) { outline: 3px solid var(--color-capital-light, #f7c85a); outline-offset: 2px; }
    [data-rarity-card][data-equipped="true"] { animation: none; border-color: #34d399; box-shadow: 0 0 0 1px #34d399, 0 0 26px -6px rgba(52,211,153,0.55); }
    [data-rarity-card][data-locked="true"] [data-rarity-art] { filter: grayscale(0.7) brightness(0.7); }
    [data-rarity-shine] { pointer-events: none; position: absolute; inset: 0; overflow: hidden; opacity: 0; transition: opacity 120ms; }
    [data-rarity-shine]::after { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 35%; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.22), transparent); }
    [data-rarity-card]:hover [data-rarity-shine] { opacity: 1; }
    [data-rarity-card]:hover [data-rarity-shine]::after { animation: rarity-card-shimmer 0.9s ease-out; }
    body[data-reduce-motion] [data-rarity-card],
    body[data-reduce-motion] [data-rarity-card]:hover { transition: none; transform: none; animation: none; }
    body[data-reduce-motion] [data-rarity-shine] { display: none; }
    body[data-high-contrast] [data-rarity-card] { border-width: 2px; border-color: #f4f7f5; box-shadow: none; animation: none; background: #0a1512; }
    body[data-high-contrast] [data-rarity-card][data-equipped="true"] { animation: none; border-color: #6ee7b7; outline: 2px solid #6ee7b7; }
  `;
  document.head.appendChild(style);
}

@customElement("rarity-card")
export class RarityCard extends LitElement {
  @property({ attribute: false }) resolved!: ResolvedCosmetic;
  @property({ attribute: false }) variants: readonly ResolvedCosmetic[] = [];
  @property({ type: String }) activeVariantKey: string | null = null;
  @property({ type: Boolean }) equipped = false;
  @property({ type: Boolean }) locked = false;
  @property({ type: Boolean }) interactive = true;
  @property({ type: Boolean }) hideNotOwned = false;
  /** When the player obtained the item (ms since epoch); null when unknown. */
  @property({ attribute: false }) obtainedAt: number | null = null;
  /** Shows a "New" badge (obtained in the last days). */
  @property({ type: Boolean }) isNew = false;
  /** Overrides the owned flag derived from the item's relationship. */
  @property({ attribute: false }) owned: boolean | null = null;
  @property({ attribute: false }) onActivate?: (r: ResolvedCosmetic) => void;
  @property({ attribute: false }) onVariantActivate?: (
    r: ResolvedCosmetic,
  ) => void;
  @property({ attribute: false }) priceContent:
    | TemplateResult
    | typeof nothing = nothing;
  @property({ attribute: false }) actionContent:
    | TemplateResult
    | typeof nothing = nothing;

  createRenderRoot() {
    return this;
  }

  private get shown(): ResolvedCosmetic {
    return (
      this.variants.find((v) => v.key === this.activeVariantKey) ??
      this.resolved
    );
  }

  private isOwned(): boolean {
    return this.owned ?? this.shown.relationship === "owned";
  }

  private renderSwatches() {
    const swatches = this.variants.filter((v) => v.colorPalette !== null);
    if (!this.interactive || swatches.length < 2) return nothing;
    const activeKey = this.shown.key;
    return html`<div
      data-rarity-swatches
      class="flex flex-wrap items-center justify-center gap-0.5 px-2 pb-2"
    >
      ${swatches.map((variant) => {
        const palette = variant.colorPalette!;
        const label = translateCosmetic(
          "territory_patterns.color_palette",
          palette.name,
        );
        const active = variant.key === activeKey;
        return html`<button
          type="button"
          data-variant-key=${variant.key}
          title=${label}
          aria-label=${label}
          aria-pressed=${active ? "true" : "false"}
          class="flex h-8 w-8 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-capital-light"
          @click=${(event: Event) => {
            event.stopPropagation();
            this.onVariantActivate?.(variant);
          }}
        >
          <span
            aria-hidden="true"
            class="h-4 w-4 rounded-full ${active
              ? "ring-2 ring-white ring-offset-1 ring-offset-black"
              : "ring-1 ring-white/30"}"
            style="background: linear-gradient(135deg, ${palette.primaryColor} 50%, ${palette.secondaryColor} 50%)"
          ></span>
        </button>`;
      })}
    </div>`;
  }

  private renderBadge(owned: boolean) {
    if (this.isNew && owned) {
      return html`<span
          data-rarity-badge="new"
          class="absolute right-2 top-2 z-[2] inline-flex items-center rounded-full bg-capital px-2 py-0.5 text-[11px] font-bold text-capital-ink shadow-lg"
          >${translateText("shop.new_badge")}</span
        >${this.renderBadgeMain(owned)}`;
    }
    return this.renderBadgeMain(owned);
  }

  private renderBadgeMain(owned: boolean) {
    if (this.equipped) {
      return html`<span
        data-rarity-badge="equipped"
        class="absolute left-2 top-2 z-[2] inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-emerald-950 shadow-lg ring-1 ring-emerald-200/70"
        >${shopIcon("check", "size-3")}${translateText(
          "inventory.equipped",
        )}</span
      >`;
    }
    if (!owned && this.hideNotOwned && !this.locked) return nothing;
    if (this.locked || !owned) {
      return html`<span
        data-rarity-badge="locked"
        class="absolute left-2 top-2 z-[2] inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white/80 ring-1 ring-white/20"
        >${shopIcon("lock", "size-3")}${translateText("shop.not_owned")}</span
      >`;
    }
    return html`<span
      data-rarity-badge="owned"
      class="absolute left-2 top-2 z-[2] inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-300/30"
      >${shopIcon("check", "size-3")}${translateText("shop.owned")}</span
    >`;
  }

  render() {
    const item = this.shown;
    const rarity = cosmeticRarity(item);
    const owned = this.isOwned();
    const name = cosmeticDisplayName(item);
    const rarityLabel = cosmeticRarityLabel(item);
    const body = html`
      <span
        data-rarity-art
        class="relative block aspect-square w-full overflow-hidden rounded-lg bg-black/30 p-2 ring-1 ring-inset ring-white/[0.06]"
      >
        <cosmetic-preview .resolved=${item} size="card"></cosmetic-preview>
        ${this.renderBadge(owned)}
      </span>
      <span class="mt-2 flex w-full flex-col items-start gap-0.5 text-left">
        <span
          data-rarity-name
          class="w-full break-words font-display text-[15px] font-bold leading-tight text-white"
          >${name}</span
        >
        <span
          data-rarity-label
          class="inline-flex items-center gap-1 text-xs font-semibold"
          style="color: var(--rc)"
          >${shopIcon("gem", "size-3.5")}${rarityLabel}</span
        >
        ${this.obtainedAt !== null
          ? html`<span
              data-rarity-obtained
              class="text-[11px] font-medium text-white/50"
              >${translateText("shop.obtained_on", {
                date: new Date(this.obtainedAt).toLocaleDateString(
                  currentLanguage(),
                  { day: "numeric", month: "short", year: "numeric" },
                ),
              })}</span
            >`
          : nothing}
      </span>
    `;
    return html`<div
      data-rarity-card
      data-rarity=${rarity}
      data-equipped=${this.equipped ? "true" : "false"}
      data-owned=${owned ? "true" : "false"}
      data-locked=${this.locked ? "true" : "false"}
    >
      ${rarity === "epic" || rarity === "legendary"
        ? html`<span data-rarity-shine aria-hidden="true"></span>`
        : nothing}
      ${this.interactive
        ? html`<button
            type="button"
            data-rarity-main
            aria-pressed=${owned ? (this.equipped ? "true" : "false") : nothing}
            aria-label=${`${name}, ${rarityLabel}`}
            class="flex w-full flex-1 cursor-pointer flex-col p-2.5 text-left outline-none"
            @click=${() => this.onActivate?.(item)}
          >
            ${body}
          </button>`
        : html`<div data-rarity-main class="flex w-full flex-1 flex-col p-2.5">
            ${body}
          </div>`}
      ${this.renderSwatches()}
      ${this.priceContent !== nothing
        ? html`<div data-rarity-price class="px-2.5 pb-2 text-sm text-white/80">
            ${this.priceContent}
          </div>`
        : nothing}
      ${this.actionContent !== nothing
        ? html`<div data-rarity-action class="px-2.5 pb-2.5">
            ${this.actionContent}
          </div>`
        : nothing}
    </div>`;
  }
}
