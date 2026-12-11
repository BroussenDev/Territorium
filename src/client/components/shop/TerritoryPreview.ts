import { html, LitElement, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import { ResolvedCosmetic } from "../../Cosmetics";
import { translateText } from "../../Utils";
import { cosmeticDisplayName } from "../CosmeticPresentation";
import "../CosmeticPreview";

/**
 * <territory-preview>: "your look" as it appears in a match: a territory
 * filled with the equipped skin or pattern, the crown on top, the name tag
 * with the flag, and the equipped effects below. Shared by the inventory and
 * the store (preview a purchase before buying it).
 *
 * Properties
 * - `skin`, `flag`, `crown`  the equipped items, or null for the default.
 * - `effects`   the equipped effects (small tiles under the stage).
 * - `playerName`  text of the name tag.
 * - `previewing`  true while the items shown include one the player is only
 *                 hovering, not wearing: a "Preview" pill is shown.
 * - `compact`   a slim horizontal header for narrow screens.
 * - `heading`   the title of the full layout (default: "Your look").
 *
 * It only draws what it is given, so a hovered card can swap one slot and the
 * rest of the look stays. The idle sway and crown bob stop with reduced motion
 * (styles.css) and the stage keeps a solid border in high contrast.
 */
const STYLE_ID = "territory-preview-styles";
if (typeof document !== "undefined" && !document.getElementById(STYLE_ID)) {
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    @keyframes tp-sway { 0%,100% { transform: rotate(-1.2deg) scale(1); } 50% { transform: rotate(1.2deg) scale(1.025); } }
    @keyframes tp-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
    [data-tp-stage] {
      background:
        radial-gradient(70% 60% at 50% 45%, rgba(16,185,129,0.20), transparent 70%),
        linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px) 0 0 / 28px 28px,
        linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px) 0 0 / 28px 28px,
        linear-gradient(180deg, #0d1c17, #07110d);
    }
    [data-tp-land] { animation: tp-sway 9s ease-in-out infinite; filter: drop-shadow(0 10px 16px rgba(0,0,0,0.55)) drop-shadow(0 0 1.5px rgba(255,255,255,0.6)); }
    [data-tp-crown] { animation: tp-bob 3.4s ease-in-out infinite; }
    [data-tp-shape] { clip-path: polygon(8% 38%, 20% 14%, 44% 6%, 66% 12%, 90% 26%, 96% 54%, 82% 82%, 56% 94%, 28% 90%, 10% 68%); }
    body[data-reduce-motion] [data-tp-land], body[data-reduce-motion] [data-tp-crown] { animation: none; }
    body[data-high-contrast] [data-tp-stage] { background: #0a1512; border-color: #f4f7f5; }
  `;
  document.head.appendChild(style);
}

@customElement("territory-preview")
export class TerritoryPreview extends LitElement {
  @property({ attribute: false }) skin: ResolvedCosmetic | null = null;
  @property({ attribute: false }) flag: ResolvedCosmetic | null = null;
  @property({ attribute: false }) crown: ResolvedCosmetic | null = null;
  @property({ attribute: false }) effects: readonly ResolvedCosmetic[] = [];
  @property({ type: String }) playerName = "";
  @property({ type: Boolean }) previewing = false;
  @property({ type: Boolean }) compact = false;
  @property({ type: String }) heading = "";

  createRenderRoot() {
    return this;
  }

  private renderStage() {
    const c = this.compact;
    const land = this.skin?.cosmetic
      ? html`<cosmetic-preview
          .resolved=${this.skin}
          size="detail"
        ></cosmetic-preview>`
      : html`<div
          class="h-full w-full bg-gradient-to-br from-brand-light via-brand to-emerald-900"
        ></div>`;
    return html`<div
      data-tp-stage
      class="relative overflow-hidden rounded-xl border border-white/10 ${c
        ? "h-24 w-32 shrink-0"
        : "aspect-[5/4] w-full"}"
    >
      <div data-tp-land class="absolute ${c ? "inset-2" : "inset-[9%]"}">
        <div data-tp-shape class="h-full w-full overflow-hidden">${land}</div>
      </div>
      ${this.crown?.cosmetic
        ? html`<div
            data-tp-crown
            class="pointer-events-none absolute left-1/2 -translate-x-1/2 ${c
              ? "top-0.5 size-8"
              : "top-[3%] size-16"}"
          >
            <cosmetic-preview
              .resolved=${this.crown}
              size="detail"
            ></cosmetic-preview>
          </div>`
        : nothing}
      <div
        data-tp-nametag
        class="absolute left-1/2 flex max-w-[88%] -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/20 bg-black/65 text-white shadow-lg ${c
          ? "bottom-1 px-1.5 py-0.5 text-[10px]"
          : "bottom-[7%] px-2.5 py-1 text-xs"}"
      >
        ${this.flag?.cosmetic
          ? html`<span
              data-tp-flag
              class="block shrink-0 overflow-hidden rounded-[2px] ${c
                ? "h-3 w-4"
                : "h-4 w-6"}"
            >
              <cosmetic-preview
                .resolved=${this.flag}
                size="detail"
              ></cosmetic-preview>
            </span>`
          : nothing}
        <span class="truncate font-display font-bold">${this.playerName}</span>
      </div>
      ${this.previewing
        ? html`<span
            data-tp-previewing
            class="absolute right-2 top-2 rounded-full bg-capital px-2 py-0.5 text-[10px] font-bold text-capital-ink"
            >${translateText("shop.previewing")}</span
          >`
        : nothing}
    </div>`;
  }

  private renderSummary() {
    const worn = [this.skin, this.flag, this.crown].filter(
      (item): item is ResolvedCosmetic =>
        item?.cosmetic !== null && item?.cosmetic !== undefined,
    );
    if (worn.length === 0 && this.effects.length === 0) {
      return html`<p data-tp-empty class="text-sm text-white/60">
        ${translateText("shop.nothing_equipped")}
      </p>`;
    }
    return html`<ul
      data-tp-worn
      class="flex flex-wrap gap-1.5 ${this.compact ? "" : "justify-center"}"
    >
      ${[...worn, ...this.effects].map(
        (item) =>
          html`<li
            class="max-w-full truncate rounded-full border border-white/12 bg-white/5 px-2.5 py-1 text-xs font-semibold text-white/80"
          >
            ${cosmeticDisplayName(item)}
          </li>`,
      )}
    </ul>`;
  }

  render() {
    if (this.compact) {
      return html`<div
        data-territory-preview="compact"
        class="flex items-center gap-3"
        aria-label=${translateText("shop.your_look")}
      >
        ${this.renderStage()}
        <div class="min-w-0 flex-1">
          <p class="mb-1.5 font-display text-sm font-bold text-white">
            ${translateText("shop.your_look")}
          </p>
          ${this.renderSummary()}
        </div>
      </div>`;
    }
    return html`<div
      data-territory-preview="full"
      class="flex flex-col gap-3"
      aria-label=${translateText("shop.your_look")}
    >
      <h2 class="font-display text-lg font-bold text-white">
        ${this.heading || translateText("shop.your_look")}
      </h2>
      ${this.renderStage()}${this.renderSummary()}
    </div>`;
  }
}
