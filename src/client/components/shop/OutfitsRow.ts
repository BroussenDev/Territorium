import { html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { translateText } from "../../Utils";
import "../CosmeticPreview";
import { isNumberedSlot, OUTFIT_NAME_MAX, OutfitView } from "./Outfits";
import { shopIcon } from "./ShopIcons";

/**
 * <outfits-row>: the saved looks ("loadouts") as named slots, each with a tiny
 * thumbnail. One click wears an outfit; the worn one mirrors what the player
 * equips. Shared by the inventory and any screen that lets the player switch
 * looks.
 *
 * Properties
 * - `outfits`   OutfitView[] (see Outfits.ts: resolveOutfit / outfitViews).
 * - `canAdd`    whether another slot may be saved (the limit is MAX_LOADOUTS).
 * - `canUnequip`  enables the "Unequip all" button.
 * - `onApply(name)`, `onAdd()`, `onDelete(name)`, `onRename(from, to)`,
 *   `onUnequipAll()`  the actions; the host owns the storage.
 *
 * The active slot shows rename and delete buttons. Renaming is inline: Enter
 * saves, Escape cancels.
 */
@customElement("outfits-row")
export class OutfitsRow extends LitElement {
  @property({ attribute: false }) outfits: readonly OutfitView[] = [];
  @property({ type: Boolean }) canAdd = false;
  @property({ type: Boolean }) canUnequip = false;
  @property({ attribute: false }) onApply?: (name: string) => void;
  @property({ attribute: false }) onAdd?: () => void;
  @property({ attribute: false }) onDelete?: (name: string) => void;
  @property({ attribute: false }) onRename?: (from: string, to: string) => void;
  @property({ attribute: false }) onUnequipAll?: () => void;
  @state() private renaming: string | null = null;

  createRenderRoot() {
    return this;
  }

  private label(name: string): string {
    return isNumberedSlot(name)
      ? translateText("shop.outfit_n", { n: Number(name) })
      : name;
  }

  private commitRename(from: string, input: HTMLInputElement) {
    const to = input.value.trim();
    this.renaming = null;
    if (to !== "" && to !== from) this.onRename?.(from, to);
  }

  private renderThumb(outfit: OutfitView) {
    return html`<span
      data-outfit-thumb
      class="relative block size-12 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/40"
    >
      ${outfit.skin?.cosmetic
        ? html`<cosmetic-preview
            .resolved=${outfit.skin}
            size="detail"
          ></cosmetic-preview>`
        : html`<span
            class="block h-full w-full bg-gradient-to-br from-brand-light to-emerald-900 opacity-70"
          ></span>`}
      ${outfit.crown?.cosmetic
        ? html`<span class="absolute left-0.5 top-0.5 block size-4"
            ><cosmetic-preview
              .resolved=${outfit.crown}
              size="detail"
            ></cosmetic-preview
          ></span>`
        : nothing}
      ${outfit.flag?.cosmetic
        ? html`<span
            class="absolute bottom-0.5 right-0.5 block h-2.5 w-4 overflow-hidden rounded-[1px]"
            ><cosmetic-preview
              .resolved=${outfit.flag}
              size="detail"
            ></cosmetic-preview
          ></span>`
        : nothing}
    </span>`;
  }

  private renderSlot(outfit: OutfitView) {
    const name = outfit.name;
    if (this.renaming === name) {
      return html`<div
        data-outfit-rename
        class="flex items-center gap-2 rounded-xl border border-capital/60 bg-black/40 p-2"
      >
        ${this.renderThumb(outfit)}
        <input
          type="text"
          maxlength=${OUTFIT_NAME_MAX}
          .value=${isNumberedSlot(name) ? "" : name}
          aria-label=${translateText("shop.outfit_rename")}
          placeholder=${translateText("shop.outfit_name_placeholder")}
          class="h-9 w-32 rounded-md border border-white/20 bg-black/50 px-2 text-sm text-white outline-none focus:border-capital"
          @keydown=${(event: KeyboardEvent) => {
            event.stopPropagation();
            if (event.key === "Enter") {
              this.commitRename(name, event.target as HTMLInputElement);
            } else if (event.key === "Escape") {
              this.renaming = null;
            }
          }}
          @blur=${(event: FocusEvent) =>
            this.commitRename(name, event.target as HTMLInputElement)}
        />
      </div>`;
    }
    return html`<div
      data-outfit=${name}
      class="flex items-stretch overflow-hidden rounded-xl border ${outfit.active
        ? "border-emerald-400 bg-emerald-500/15"
        : "border-white/12 bg-white/5 hover:bg-white/10"}"
    >
      <button
        type="button"
        data-outfit-apply=${name}
        aria-pressed=${outfit.active ? "true" : "false"}
        aria-label=${translateText("shop.outfit_wear", {
          name: this.label(name),
        })}
        class="flex cursor-pointer items-center gap-2.5 p-2 pr-3 text-left outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-capital-light"
        @click=${() => this.onApply?.(name)}
      >
        ${this.renderThumb(outfit)}
        <span class="flex min-w-0 flex-col">
          <span
            class="max-w-28 truncate font-display text-sm font-bold text-white"
            >${this.label(name)}</span
          >
          <span
            class="text-[11px] font-semibold ${outfit.active
              ? "text-emerald-300"
              : "text-white/50"}"
            >${outfit.active
              ? translateText("shop.outfit_worn")
              : translateText("shop.outfit_wear_short")}</span
          >
        </span>
      </button>
      ${outfit.active
        ? html`<div class="flex flex-col border-l border-white/15">
            <button
              type="button"
              data-outfit-rename-button=${name}
              aria-label=${translateText("shop.outfit_rename")}
              title=${translateText("shop.outfit_rename")}
              class="flex flex-1 cursor-pointer items-center px-2 text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-capital-light"
              @click=${() => (this.renaming = name)}
            >
              ${shopIcon("pencil", "size-4")}
            </button>
            <button
              type="button"
              data-outfit-delete=${name}
              aria-label=${translateText("inventory.loadout_delete_target", {
                name: this.label(name),
              })}
              title=${translateText("shop.delete")}
              class="flex flex-1 cursor-pointer items-center border-t border-white/15 px-2 text-white/60 hover:bg-red-500/20 hover:text-red-200 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-capital-light"
              @click=${() => this.onDelete?.(name)}
            >
              ${shopIcon("trash", "size-4")}
            </button>
          </div>`
        : nothing}
    </div>`;
  }

  updated() {
    if (this.renaming !== null) {
      const input = this.querySelector<HTMLInputElement>(
        "[data-outfit-rename] input",
      );
      if (input && document.activeElement !== input) input.focus();
    }
  }

  render() {
    return html`<section
      data-outfits-row
      aria-label=${translateText("shop.outfits")}
    >
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="font-display text-base font-bold text-white">
            ${translateText("shop.outfits")}
          </h2>
          <p class="text-xs text-white/55">
            ${translateText("shop.outfits_hint")}
          </p>
        </div>
        <button
          type="button"
          data-inventory-unequip-all
          ?disabled=${!this.canUnequip}
          class="cursor-pointer rounded-md border border-white/15 bg-white/5 px-3 py-1.5 font-display text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-capital-light"
          @click=${() => this.onUnequipAll?.()}
        >
          ${translateText("inventory.unequip_all")}
        </button>
      </div>
      <div class="flex flex-wrap items-stretch gap-2">
        ${this.outfits.map((outfit) => this.renderSlot(outfit))}
        <button
          type="button"
          data-outfit-add
          ?disabled=${!this.canAdd}
          class="inline-flex min-h-16 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-white/30 px-4 font-display text-sm font-semibold text-white/80 transition-colors hover:border-capital/70 hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-capital-light"
          @click=${() => this.onAdd?.()}
        >
          <span class="text-capital-light">${shopIcon("plus", "size-5")}</span>
          ${translateText("shop.outfit_save")}
        </button>
      </div>
    </section>`;
  }
}
