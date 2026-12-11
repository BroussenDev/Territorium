import { html, LitElement } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { UserMeResponse } from "../../../core/ApiSchemas";
import { translateText } from "../../Utils";
import type { CreatorChangedDetail } from "../CreatorCodePanel";
import "../SupportCreatorDialog";
import { shopIcon } from "./ShopIcons";

export type SupportCreatorMode = "ready" | "sign_in";

/**
 * Who may open the creator-code dialog: a signed-in account whose profile
 * carries the creator field. A signed-out visitor and a guest account (no
 * `creator` on the profile) get a sign-in hint instead.
 */
export function supportCreatorMode(
  userMe: UserMeResponse | false,
): SupportCreatorMode {
  if (userMe === false) return "sign_in";
  return userMe.player.creator === undefined ? "sign_in" : "ready";
}

/**
 * <support-creator-button>: the compact "Support a creator" pill, with the
 * dialog it opens. Shared by the inventory and the store.
 *
 * Properties
 * - `userMe`      the signed-in profile, or `false`. Decides the mode (see
 *                 supportCreatorMode).
 * - `onSignIn`    called by the pill in sign-in mode (default: the account
 *                 page).
 *
 * Events: `creator-changed` (detail: CreatorChangedDetail) after the player
 * binds or unbinds a code; the profile object is updated in place.
 *
 * The tooltip says what a code does in one sentence (store.support_creator_desc).
 * Gold heart-plus icon, Territorium display font.
 */
@customElement("support-creator-button")
export class SupportCreatorButton extends LitElement {
  @property({ attribute: false }) userMe: UserMeResponse | false = false;
  @property({ attribute: false }) onSignIn?: () => void;
  @state() private open = false;

  createRenderRoot() {
    return this;
  }

  private activate() {
    if (supportCreatorMode(this.userMe) === "sign_in") {
      if (this.onSignIn) this.onSignIn();
      else window.showPage?.("page-account");
      return;
    }
    this.open = true;
  }

  private onChanged = (event: CustomEvent<CreatorChangedDetail>) => {
    if (this.userMe !== false) {
      this.userMe.player.creator = event.detail.creator;
    }
    this.requestUpdate();
    this.dispatchEvent(
      new CustomEvent("creator-changed", { detail: event.detail }),
    );
  };

  render() {
    const mode = supportCreatorMode(this.userMe);
    const creator =
      this.userMe === false ? undefined : this.userMe.player.creator;
    const supporting = mode === "ready" && creator ? creator : null;
    const label =
      mode === "sign_in"
        ? translateText("shop.creator_sign_in")
        : supporting
          ? supporting.displayName
          : translateText("store.support_creator");
    const tooltip =
      mode === "sign_in"
        ? translateText("shop.creator_sign_in_hint")
        : supporting
          ? translateText("creator_code.supporting", {
              name: supporting.displayName,
              code: supporting.code,
            })
          : translateText("store.support_creator_desc");
    return html`<button
        type="button"
        data-support-creator-button
        data-mode=${mode}
        title=${tooltip}
        aria-label=${`${label}. ${tooltip}`}
        class="inline-flex h-9 max-w-full cursor-pointer items-center gap-2 rounded-full border px-3.5 font-display text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-capital-light ${supporting
          ? "border-capital/70 bg-capital/15 text-capital-light hover:bg-capital/25"
          : "border-white/20 bg-white/5 text-white/85 hover:border-capital/60 hover:bg-white/10 hover:text-white"}"
        @click=${() => this.activate()}
      >
        <span class="text-capital-light"
          >${shopIcon("creator", "size-[18px]")}</span
        >
        <span class="truncate">${label}</span>
      </button>
      ${this.open && this.userMe !== false
        ? html`<support-creator-dialog
            .creator=${this.userMe.player.creator}
            @close=${() => (this.open = false)}
            @creator-changed=${this.onChanged}
          ></support-creator-dialog>`
        : ""}`;
  }
}
