import { html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { reduceMotionEnabled } from "../../Accessibility";
import { ResolvedCosmetic } from "../../Cosmetics";
import { translateText } from "../../Utils";
import {
  cosmeticDisplayName,
  cosmeticRarity,
  cosmeticRarityLabel,
} from "../CosmeticPresentation";
import "./RarityCard";
import { shopIcon } from "./ShopIcons";

export const UNLOCK_REVEAL_MS = 1600;

/**
 * <unlock-reveal>: a short reveal for an item the player has just got.
 * Shared by the inventory (new items since the last visit) and the store
 * (right after a purchase).
 *
 * Properties
 * - `resolved`   the new item. Required.
 * - `canEquip`   shows the "Equip now" button (default true).
 * - `inventoryLink`  shows a "View in inventory" button (the store sets it).
 *
 * Events (bubbling): `unlock-equip` (detail: the item), `unlock-close` and
 * `unlock-inventory` (the player asked to see it in the inventory).
 *
 * Animated mode (about 1.6 seconds): the card turns in, a ring and rays in the
 * rarity colour burst once, then the card settles. Everything happens once, so
 * nothing flashes (far below 3 Hz). The player can skip it with a click, Enter,
 * Space or Escape, which shows the finished card at once.
 *
 * Static mode: when `reduceMotionEnabled()` is true the same dialog opens as an
 * instant, still card with no transition, burst or timer. `data-reveal-mode`
 * tells which one is active.
 */
@customElement("unlock-reveal")
export class UnlockReveal extends LitElement {
  @property({ attribute: false }) resolved!: ResolvedCosmetic;
  @property({ type: Boolean }) canEquip = true;
  @property({ type: Boolean }) inventoryLink = false;
  @state() private settled = false;
  private animated = true;
  private timer: ReturnType<typeof setTimeout> | null = null;

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    this.animated = !reduceMotionEnabled();
    this.settled = !this.animated;
    if (this.animated) {
      this.timer = setTimeout(() => this.settle(), UNLOCK_REVEAL_MS);
    }
    window.addEventListener("keydown", this.onKeyDown);
  }

  disconnectedCallback() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    window.removeEventListener("keydown", this.onKeyDown);
    super.disconnectedCallback();
  }

  firstUpdated() {
    this.querySelector<HTMLButtonElement>("[data-reveal-primary]")?.focus();
  }

  private settle() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.settled = true;
  }

  /** Skips the animation when it still runs; otherwise closes. */
  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    if (!this.settled) this.settle();
    else this.close();
  };

  private close() {
    this.dispatchEvent(new CustomEvent("unlock-close", { bubbles: true }));
  }

  private openInventory() {
    this.dispatchEvent(new CustomEvent("unlock-inventory", { bubbles: true }));
  }

  private equip() {
    this.dispatchEvent(
      new CustomEvent("unlock-equip", {
        bubbles: true,
        detail: this.resolved,
      }),
    );
  }

  render() {
    const rarity = cosmeticRarity(this.resolved);
    const name = cosmeticDisplayName(this.resolved);
    const animating = this.animated && !this.settled;
    return html`<style>
        @keyframes unlock-flip {
          0% {
            transform: perspective(900px) rotateY(100deg) scale(0.7);
            opacity: 0;
          }
          55% {
            transform: perspective(900px) rotateY(-8deg) scale(1.04);
            opacity: 1;
          }
          100% {
            transform: perspective(900px) rotateY(0) scale(1);
            opacity: 1;
          }
        }
        @keyframes unlock-ring {
          0% {
            transform: scale(0.3);
            opacity: 0.9;
          }
          100% {
            transform: scale(2.6);
            opacity: 0;
          }
        }
        @keyframes unlock-ray {
          0% {
            transform: rotate(var(--a)) translateY(0) scaleY(0.4);
            opacity: 0.9;
          }
          100% {
            transform: rotate(var(--a)) translateY(-150px) scaleY(1);
            opacity: 0;
          }
        }
        [data-reveal-card][data-animating="true"] {
          animation: unlock-flip 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) both;
        }
        [data-reveal-ring][data-animating="true"] {
          animation: unlock-ring 1.1s ease-out 0.45s both;
        }
        [data-reveal-ray][data-animating="true"] {
          animation: unlock-ray 1s ease-out 0.5s both;
        }
        body[data-reduce-motion] [data-reveal-card],
        body[data-reduce-motion] [data-reveal-ring],
        body[data-reduce-motion] [data-reveal-ray] {
          animation: none !important;
        }
      </style>
      <div
        data-unlock-reveal
        data-reveal-mode=${this.animated ? "animated" : "static"}
        data-settled=${this.settled ? "true" : "false"}
        role="dialog"
        aria-modal="true"
        aria-label=${translateText("shop.unlocked_title")}
        class="fixed inset-0 z-[10030] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        @click=${(event: Event) => {
          if (event.target !== event.currentTarget) return;
          if (!this.settled) this.settle();
          else this.close();
        }}
      >
        <div class="relative flex w-full max-w-xs flex-col items-center gap-4">
          <p
            class="font-display text-sm font-semibold uppercase tracking-[0.2em] text-capital-light"
          >
            ${translateText("shop.unlocked_title")}
          </p>
          <div
            data-rarity-wrap=${rarity}
            class="relative w-56"
            style="--burst: ${burstColor(rarity)}"
          >
            ${this.animated
              ? html`<span
                    data-reveal-ring
                    data-animating=${animating ? "true" : "false"}
                    aria-hidden="true"
                    class="pointer-events-none absolute left-1/2 top-1/2 -ml-28 -mt-28 size-56 rounded-full border-4 ${animating
                      ? ""
                      : "hidden"}"
                    style="border-color: var(--burst)"
                  ></span>
                  ${[0, 45, 90, 135, 180, 225, 270, 315].map(
                    (angle) =>
                      html`<span
                        data-reveal-ray
                        data-animating=${animating ? "true" : "false"}
                        aria-hidden="true"
                        class="pointer-events-none absolute left-1/2 top-1/2 h-10 w-1 rounded-full ${animating
                          ? ""
                          : "hidden"}"
                        style="--a: ${angle}deg; background: var(--burst); transform-origin: 50% 0"
                      ></span>`,
                  )}`
              : nothing}
            <div
              data-reveal-card
              data-animating=${animating ? "true" : "false"}
            >
              <rarity-card
                .resolved=${this.resolved}
                .interactive=${false}
                .owned=${true}
              ></rarity-card>
            </div>
          </div>
          <p class="text-center text-sm text-white/80" aria-live="polite">
            ${translateText("shop.unlocked_body", {
              name,
              rarity: cosmeticRarityLabel(this.resolved),
            })}
          </p>
          <div class="flex w-full flex-wrap justify-center gap-2">
            ${this.canEquip
              ? html`<button
                  type="button"
                  data-reveal-primary
                  class="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-brand px-5 font-display text-sm font-bold text-white transition-colors hover:bg-brand-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light"
                  @click=${() => this.equip()}
                >
                  ${shopIcon("check", "size-4")}${translateText(
                    "shop.equip_now",
                  )}
                </button>`
              : nothing}
            ${this.inventoryLink
              ? html`<button
                  type="button"
                  data-reveal-inventory
                  class="inline-flex h-11 cursor-pointer items-center rounded-lg border border-white/20 bg-white/5 px-5 font-display text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light"
                  @click=${() => this.openInventory()}
                >
                  ${translateText("shop.view_inventory")}
                </button>`
              : nothing}
            <button
              type="button"
              data-reveal-close
              class="inline-flex h-11 cursor-pointer items-center rounded-lg border border-white/20 bg-white/5 px-5 font-display text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light"
              @click=${() => (this.settled ? this.close() : this.settle())}
            >
              ${this.settled
                ? translateText("common.close")
                : translateText("shop.skip")}
            </button>
          </div>
        </div>
      </div>`;
  }
}

function burstColor(rarity: string): string {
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
      return "#d1d5db";
  }
}
