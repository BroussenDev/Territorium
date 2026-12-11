import { html, LitElement, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";
import {
  type ClanCrest,
  CREST_COLOR_NAMES,
  CREST_COLORS,
  CREST_FRAMES,
  CREST_SHAPES,
  CREST_SYMBOLS,
  type CrestColor,
  crestOf,
  crestPartItem,
  formatCrest,
} from "../../../core/ClanCrest";
import { translateText } from "../../Utils";
import "./ClanCrestBadge";

/**
 * The leader's crest picker in Manage: a live preview beside pickers for the
 * shape, the field and charge colors, and the symbol. Emits `crest-change`
 * with the stored string on every pick; saving is left to the settings form.
 */
@customElement("clan-crest-editor")
export class ClanCrestEditor extends LitElement {
  createRenderRoot() {
    return this;
  }

  @property() tag = "";
  @property() value: string | null = null;
  // Sealed parts ("color:bronze") the clan bought with seals; the others of
  // them stay locked until the clan buys them on the Weekly challenge shelf.
  @property({ attribute: false }) unlocked: string[] = [];

  private isLocked(kind: "color" | "symbol" | "frame", name: string): boolean {
    const item = crestPartItem(`${kind}:${name}`);
    return item !== null && !this.unlocked.includes(item);
  }

  private partName(kind: "color" | "symbol" | "frame", name: string): string {
    return crestPartItem(`${kind}:${name}`) !== null
      ? translateText(`clan_weekly.item_${kind}_${name}`)
      : translateText(`clan_modal.crest_${kind}_${name}`);
  }

  private get crest(): ClanCrest {
    return crestOf(this.value, this.tag);
  }

  private pick(change: Partial<ClanCrest>) {
    const next = { ...this.crest, ...change };
    // A charge the color of its field would vanish: swap the two instead.
    if (next.field === next.charge) {
      if (change.field) next.charge = this.crest.field;
      else next.field = this.crest.charge;
    }
    this.value = formatCrest(next);
    this.dispatchEvent(
      new CustomEvent("crest-change", {
        detail: { crest: this.value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private label(key: string): TemplateResult {
    return html`<div class="text-[10px] font-bold text-white/40 mb-2">
      ${translateText(key)}
    </div>`;
  }

  private option(
    selected: boolean,
    title: string,
    content: TemplateResult,
    onPick: () => void,
    locked = false,
  ): TemplateResult {
    const label = locked
      ? `${title} - ${translateText("clan_weekly.locked_hint")}`
      : title;
    return html`<button
      type="button"
      title=${label}
      aria-label=${label}
      aria-pressed=${selected}
      ?disabled=${locked}
      @click=${onPick}
      class="flex items-center justify-center w-11 h-11 rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${selected
        ? "border-amber-300 bg-white/15"
        : "border-white/10 bg-black/20 hover:bg-white/10"}"
    >
      ${content}
    </button>`;
  }

  private swatches(which: "field" | "charge"): TemplateResult {
    const crest = this.crest;
    return html`<div class="flex flex-wrap gap-1.5">
      ${CREST_COLOR_NAMES.map((color: CrestColor) => {
        const selected = crest[which] === color;
        const locked = this.isLocked("color", color);
        const name = locked
          ? `${this.partName("color", color)} - ${translateText("clan_weekly.locked_hint")}`
          : this.partName("color", color);
        return html`<button
          type="button"
          title=${name}
          aria-label=${name}
          aria-pressed=${selected}
          ?disabled=${locked}
          data-crest-color=${`${which}:${color}`}
          @click=${() => this.pick({ [which]: color })}
          class="w-7 h-7 rounded-full border-2 transition-transform disabled:opacity-40 disabled:cursor-not-allowed ${selected
            ? "border-amber-300 scale-110"
            : "border-white/20 hover:scale-105"}"
          style="background:${CREST_COLORS[color]}"
        ></button>`;
      })}
    </div>`;
  }

  render() {
    const crest = this.crest;
    return html`
      <div>
        <label class="block text-[10px] font-bold text-white/40 mb-2"
          >${translateText("clan_modal.crest")}</label
        >
        <div
          class="flex flex-col sm:flex-row gap-5 p-4 rounded-xl bg-black/20 border border-white/10"
        >
          <div class="flex flex-col items-center gap-2 sm:w-32 shrink-0">
            <clan-crest
              .parts=${crest}
              .tag=${this.tag}
              .size=${104}
            ></clan-crest>
            <span class="text-white/40 text-[11px] text-center"
              >${translateText("clan_modal.crest_hint")}</span
            >
          </div>
          <div class="flex-1 min-w-0 space-y-4">
            <div>
              ${this.label("clan_modal.crest_shape")}
              <div class="flex flex-wrap gap-1.5">
                ${CREST_SHAPES.map((shape) =>
                  this.option(
                    crest.shape === shape,
                    translateText(`clan_modal.crest_shape_${shape}`),
                    html`<clan-crest
                      .parts=${{ ...crest, shape }}
                      .tag=${this.tag}
                      .size=${28}
                    ></clan-crest>`,
                    () => this.pick({ shape }),
                  ),
                )}
              </div>
            </div>
            <div>
              ${this.label("clan_modal.crest_field")} ${this.swatches("field")}
            </div>
            <div>
              ${this.label("clan_modal.crest_charge")}
              ${this.swatches("charge")}
            </div>
            <div>
              ${this.label("clan_weekly.part_frame")}
              <div class="flex flex-wrap gap-1.5">
                ${this.option(
                  crest.frame === undefined,
                  translateText("clan_weekly.part_frame_none"),
                  html`<span aria-hidden="true">-</span>`,
                  () => this.pick({ frame: undefined }),
                )}
                ${CREST_FRAMES.map((frame) =>
                  this.option(
                    crest.frame === frame,
                    this.partName("frame", frame),
                    html`<clan-crest
                      .parts=${{ ...crest, frame }}
                      .tag=${this.tag}
                      .size=${28}
                    ></clan-crest>`,
                    () => this.pick({ frame }),
                    this.isLocked("frame", frame),
                  ),
                )}
              </div>
            </div>
            <div>
              ${this.label("clan_modal.crest_symbol")}
              <div class="flex flex-wrap gap-1.5">
                ${CREST_SYMBOLS.map((symbol) =>
                  this.option(
                    crest.symbol === symbol,
                    this.partName("symbol", symbol),
                    html`<clan-crest
                      .parts=${{ ...crest, symbol }}
                      .tag=${this.tag}
                      .size=${28}
                    ></clan-crest>`,
                    () => this.pick({ symbol }),
                    this.isLocked("symbol", symbol),
                  ),
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }
}
