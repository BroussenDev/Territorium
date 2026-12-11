import { html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { translateText } from "../../Utils";
import { computeProgress } from "./CollectionModel";
import { shopIcon } from "./ShopIcons";

export interface MissingChip {
  /** Identity handed back to `onMissingActivate` (a resolved item key). */
  key: string;
  label: string;
  /** Rarity name, used to tint the chip's dot. */
  rarity?: string;
}

/**
 * <collection-progress>: "N / M collected" with a bar and, optionally, the
 * "Missing" chips. Shared by the inventory and the store.
 *
 * Properties
 * - `heading`   a title for the row (a category or set name); optional.
 * - `owned`, `total`  the counts. Clamped, so owned never exceeds total.
 * - `missing`   chips for the items still to get. Each must be a real
 *               catalogue item; the chips never show a price (the store does).
 * - `maxChips`  how many chips show before "+N more" (a button that expands).
 * - `compact`   a single slim line without the chips.
 * - `countKey`  translation key of the count text, given {owned} and {total}.
 * - `onMissingActivate(key)`  called when a chip is chosen (the inventory
 *               opens the store at that item).
 *
 * The bar is a real `role="progressbar"`. A finished set swaps the bar for a
 * gold "Complete" mark. Nothing here counts down or pressures the player.
 */
@customElement("collection-progress")
export class CollectionProgress extends LitElement {
  @property({ type: String }) heading = "";
  @property({ type: Number }) owned = 0;
  @property({ type: Number }) total = 0;
  @property({ attribute: false }) missing: readonly MissingChip[] = [];
  @property({ type: Number }) maxChips = 6;
  @property({ type: Boolean }) compact = false;
  /** Translation key of the "N of M" text (default: "N / M collected"). */
  @property({ type: String }) countKey = "shop.collected";
  @property({ attribute: false }) onMissingActivate?: (key: string) => void;
  @state() private expanded = false;

  createRenderRoot() {
    return this;
  }

  private renderChips() {
    if (this.compact || this.missing.length === 0) return nothing;
    const shown = this.expanded
      ? this.missing
      : this.missing.slice(0, Math.max(1, this.maxChips));
    const hidden = this.missing.length - shown.length;
    return html`<div
      data-progress-missing
      class="mt-2 flex flex-wrap items-center gap-1.5"
    >
      <span class="text-xs font-semibold text-white/55"
        >${translateText("shop.missing")}</span
      >
      ${shown.map(
        (chip) =>
          html`<button
            type="button"
            data-missing-key=${chip.key}
            title=${translateText("shop.see_in_store")}
            class="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-white/85 transition-colors hover:border-capital/60 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light"
            @click=${() => this.onMissingActivate?.(chip.key)}
          >
            <span
              aria-hidden="true"
              class="size-2 shrink-0 rounded-full"
              data-chip-rarity=${chip.rarity ?? "common"}
              style="background: ${chipColor(chip.rarity)}"
            ></span>
            <span class="truncate">${chip.label}</span>
          </button>`,
      )}
      ${hidden > 0
        ? html`<button
            type="button"
            data-missing-more
            class="rounded-full px-2 py-1 text-xs font-semibold text-capital-light underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-capital-light"
            @click=${() => (this.expanded = true)}
          >
            ${translateText("shop.more_missing", { count: hidden })}
          </button>`
        : nothing}
    </div>`;
  }

  render() {
    const progress = computeProgress(this.owned, this.total);
    return html`<div data-collection-progress class="min-w-0">
      <div class="flex items-baseline justify-between gap-3">
        <span class="min-w-0 truncate font-display text-sm font-bold text-white"
          >${this.heading}</span
        >
        <span
          data-progress-count
          class="shrink-0 text-xs font-semibold ${progress.complete
            ? "text-capital-light"
            : "text-white/70"}"
          >${progress.complete
            ? html`<span class="inline-flex items-center gap-1"
                >${shopIcon("check", "size-3.5")}${translateText(
                  "shop.complete",
                )}</span
              >`
            : translateText(this.countKey, {
                owned: progress.owned,
                total: progress.total,
              })}</span
        >
      </div>
      <div
        role="progressbar"
        aria-label=${this.heading || translateText("shop.collection")}
        aria-valuemin="0"
        aria-valuemax=${progress.total}
        aria-valuenow=${progress.owned}
        aria-valuetext=${translateText(this.countKey, {
          owned: progress.owned,
          total: progress.total,
        })}
        class="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10"
      >
        <div
          data-progress-fill
          class="h-full rounded-full transition-[width] duration-500 ${progress.complete
            ? "bg-capital"
            : "bg-gradient-to-r from-brand to-brand-bright"}"
          style="width: ${progress.percent}%"
        ></div>
      </div>
      ${this.renderChips()}
    </div>`;
  }
}

function chipColor(rarity: string | undefined): string {
  switch (rarity) {
    case "uncommon":
      return "#4ade80";
    case "rare":
      return "#38bdf8";
    case "epic":
      return "#a78bfa";
    case "legendary":
      return "#f5b02d";
    default:
      return "rgba(255,255,255,0.45)";
  }
}
