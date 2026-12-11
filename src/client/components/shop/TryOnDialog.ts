import { html, LitElement, nothing, TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { ResolvedCosmetic } from "../../Cosmetics";
import { translateText } from "../../Utils";
import {
  cosmeticDisplayName,
  cosmeticRarity,
  cosmeticRarityLabel,
} from "../CosmeticPresentation";
import { shopIcon } from "./ShopIcons";
import { Look, lookWithItems, tryOnItems } from "./StoreModel";
import "./TerritoryPreview";

/**
 * <try-on-dialog>: "see yourself wearing it" before buying. Shows the shared
 * <territory-preview> on the player's own look with the store item swapped in,
 * and a switch back to their current look, so the two can be compared.
 *
 * Properties
 * - `resolved`       the item being tried (a bundle puts all its pieces on).
 * - `look`           what the player wears now (see StoreModel.equippedLook).
 * - `playerName`     the name tag text.
 * - `actionContent`  the item's price and buy button, exactly as the card
 *                    shows them (the dialog never prices anything itself).
 * - `owned`          the item is already the player's: no buy block.
 *
 * Events (bubbling): `try-close`.
 *
 * Nothing here buys anything. The dialog opens on the item, the toggle and
 * Escape / the close button are always available, and reduced motion removes
 * the pop-in (the global rule in styles.css).
 */
@customElement("try-on-dialog")
export class TryOnDialog extends LitElement {
  @property({ attribute: false }) resolved!: ResolvedCosmetic;
  @property({ attribute: false }) look!: Look;
  @property({ type: String }) playerName = "";
  @property({ attribute: false }) actionContent:
    | TemplateResult
    | typeof nothing = nothing;
  @property({ type: Boolean }) owned = false;
  @state() private mode: "item" | "current" = "item";

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener("keydown", this.onKeyDown);
  }

  disconnectedCallback() {
    window.removeEventListener("keydown", this.onKeyDown);
    super.disconnectedCallback();
  }

  firstUpdated() {
    this.querySelector<HTMLButtonElement>("[data-try-mode]")?.focus();
  }

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    this.close();
  };

  private close() {
    this.dispatchEvent(new CustomEvent("try-close", { bubbles: true }));
  }

  private shownLook(): Look {
    return this.mode === "item"
      ? lookWithItems(this.look, tryOnItems(this.resolved))
      : this.look;
  }

  private renderToggle() {
    const modes = [
      ["item", translateText("shop.try_with_item")],
      ["current", translateText("shop.try_current")],
    ] as const;
    return html`<div
      role="group"
      aria-label=${translateText("shop.try_toggle")}
      class="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/40 p-1"
      @keydown=${(event: KeyboardEvent) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          this.mode = this.mode === "item" ? "current" : "item";
          event.preventDefault();
          void this.updateComplete.then(() =>
            this.querySelector<HTMLButtonElement>(
              `[data-try-mode="${this.mode}"]`,
            )?.focus(),
          );
        }
      }}
    >
      ${modes.map(
        ([mode, label]) =>
          html`<button
            type="button"
            data-try-mode=${mode}
            aria-pressed=${this.mode === mode ? "true" : "false"}
            class="min-h-11 cursor-pointer rounded-lg px-3 font-display text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light ${this
              .mode === mode
              ? "bg-brand text-white"
              : "text-white/65 hover:bg-white/10 hover:text-white"}"
            @click=${() => (this.mode = mode)}
          >
            ${label}
          </button>`,
      )}
    </div>`;
  }

  render() {
    const look = this.shownLook();
    const name = cosmeticDisplayName(this.resolved);
    return html`<div
      data-try-on
      data-try-showing=${this.mode}
      role="dialog"
      aria-modal="true"
      aria-label=${translateText("shop.try_title", { name })}
      class="fixed inset-0 z-[10010] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
      @click=${(event: Event) => {
        if (event.target === event.currentTarget) this.close();
      }}
    >
      <div
        class="relative grid max-h-full w-full max-w-3xl gap-4 overflow-y-auto rounded-2xl border border-white/10 bg-[#0b1713] p-4 shadow-2xl sm:grid-cols-[1.15fr_1fr] sm:p-6"
      >
        <button
          type="button"
          data-try-close
          aria-label=${translateText("common.close")}
          class="absolute right-2 top-2 z-10 inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-capital-light"
          @click=${() => this.close()}
        >
          ${shopIcon("close", "size-5")}
        </button>
        <territory-preview
          .skin=${look.skin}
          .flag=${look.flag}
          .crown=${look.crown}
          .effects=${look.effects}
          .playerName=${this.playerName}
          .previewing=${this.mode === "item"}
          heading=${this.mode === "item"
            ? translateText("shop.try_you_with", { name })
            : translateText("shop.your_look")}
        ></territory-preview>
        <div class="flex flex-col gap-3 sm:pt-8">
          ${this.renderToggle()}
          <div class="min-w-0">
            <p class="break-words font-display text-xl font-bold text-white">
              ${name}
            </p>
            <p
              class="text-sm font-semibold"
              data-try-rarity=${cosmeticRarity(this.resolved)}
            >
              ${cosmeticRarityLabel(this.resolved)}
            </p>
          </div>
          <p class="text-xs text-white/55">${translateText("shop.try_note")}</p>
          ${this.owned
            ? html`<p
                data-try-owned
                class="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-sm font-bold text-emerald-200"
              >
                ${translateText("shop.owned")}
              </p>`
            : this.actionContent}
        </div>
      </div>
    </div>`;
  }
}
