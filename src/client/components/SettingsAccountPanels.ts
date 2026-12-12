import { html, LitElement, nothing, svg, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import type { UserMeResponse } from "../../core/ApiSchemas";
import { assetUrl } from "../../core/AssetUrls";
import {
  canUnlinkDiscord,
  hasLinkedIdentity,
  isSteamPrimaryUser,
} from "../AccountIdentity";
import { getUserMe, invalidateUserMe } from "../Api";
import { linkDiscord, linkGoogle } from "../Auth";
import { desktopDiscordLink, isDesktopShell } from "../DesktopShell";
import { unlinkDiscord, type UnlinkDiscordResult } from "../DiscordShare";
import { showInGameAlert, showInGameConfirm } from "../InGameModal";
import { showToast, translateText } from "../Utils";
import "./AccountSettingsPanel";
import type { AccountSettingsPanel } from "./AccountSettingsPanel";
import { steamGlyph } from "./ui/SteamLinkButton";

/**
 * The account rows of Settings > Account and privacy: the linked sign-in
 * methods (with Discord's unlink), and the account settings that used to
 * be their own modal (email updates, two-step sign-in, account deletion).
 *
 * Both read the session the same way: the cached /users/@me, then every
 * `userMeResponse` broadcast, so a link or unlink anywhere shows here.
 */
abstract class SessionPanel extends LitElement {
  @state() protected userMe: UserMeResponse | false | null = null;

  createRenderRoot() {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("userMeResponse", this.onUserMe);
    void getUserMe().then((me) => {
      // A broadcast that landed first is the fresher answer.
      this.userMe ??= me;
    });
  }

  disconnectedCallback(): void {
    document.removeEventListener("userMeResponse", this.onUserMe);
    super.disconnectedCallback();
  }

  private onUserMe = (event: Event) => {
    this.userMe = (event as CustomEvent<UserMeResponse | false>).detail;
  };

  /** The account, or null for no session or a guest one. */
  protected get account(): UserMeResponse | null {
    const me = this.userMe;
    if (me === null || me === false) return null;
    return hasLinkedIdentity(me.user) ? me : null;
  }
}

type Provider = "email" | "google" | "discord" | "steam";

interface ProviderRow {
  id: Provider;
  name: string;
  /** Who the link points at (an address, a Discord name), when known. */
  detail: string | null;
  linked: boolean;
  icon: TemplateResult;
  action: TemplateResult | typeof nothing;
}

const emailGlyph = svg`<svg
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 24 24"
  class="size-5"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>`;

const checkGlyph = svg`<svg
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 24 24"
  class="size-3.5"
  fill="none"
  stroke="currentColor"
  stroke-width="2.6"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>`;

const BUTTON_CLASS =
  "inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/80 disabled:cursor-not-allowed disabled:opacity-50";

/** Translated message of each refused unlink. */
const UNLINK_FAILURE_KEYS: Record<
  Exclude<UnlinkDiscordResult, "ok">,
  string
> = {
  only_login: "user_setting.unlink_discord_only_login",
  not_linked: "user_setting.unlink_discord_failed",
  banned: "user_setting.unlink_discord_banned",
  rate_limited: "user_setting.unlink_discord_rate_limited",
  logged_out: "user_setting.linked_accounts_signed_out",
  failed: "user_setting.unlink_discord_failed",
};

@customElement("linked-accounts-panel")
export class LinkedAccountsPanel extends SessionPanel {
  @state() private unlinking = false;

  render() {
    if (this.userMe === null) return nothing;
    const account = this.account;
    if (account === null) {
      return html`<p
        data-linked-accounts-signed-out
        class="rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-white/60"
      >
        ${translateText("user_setting.linked_accounts_signed_out")}
      </p>`;
    }
    const rows = this.rows(account.user);
    return html`
      <div
        data-linked-accounts
        class="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/5 p-4"
      >
        <div class="flex flex-col">
          <span class="text-base font-bold text-white"
            >${translateText("user_setting.section_account_linked")}</span
          >
          <span class="text-sm leading-snug text-white/60"
            >${translateText("user_setting.linked_accounts_desc")}</span
          >
        </div>
        <ul class="flex flex-col divide-y divide-white/10">
          ${rows.map((row) => this.renderRow(row))}
        </ul>
        ${account.user.discord !== undefined && !canUnlinkDiscord(account.user)
          ? html`<p
              id="linked-discord-only-login"
              data-discord-only-login
              class="text-xs text-amber-200/80"
            >
              ${translateText("user_setting.unlink_discord_only_login")}
            </p>`
          : html`<p class="text-xs text-white/45">
              ${translateText("user_setting.linked_accounts_hint")}
            </p>`}
      </div>
    `;
  }

  private rows(user: UserMeResponse["user"]): ProviderRow[] {
    const email = (user.email ?? "") !== "" ? user.email! : null;
    const discordName = user.discord
      ? (user.discord.global_name ?? user.discord.username)
      : null;
    return [
      {
        id: "email",
        name: translateText("user_setting.linked_email"),
        detail: email,
        linked: email !== null,
        icon: html`<span
          class="flex size-10 items-center justify-center rounded-lg bg-white/10 text-white/80"
          >${emailGlyph}</span
        >`,
        action: nothing,
      },
      {
        id: "google",
        name: "Google",
        detail: user.google?.email ?? null,
        linked: user.google !== undefined,
        icon: html`<span
          class="flex size-10 items-center justify-center rounded-lg bg-white"
          ><img
            src=${assetUrl("images/GoogleLogo.svg")}
            alt=""
            aria-hidden="true"
            class="size-5"
        /></span>`,
        action:
          user.google === undefined && !isSteamPrimaryUser(user)
            ? this.linkButton("google", () => this.handleLinkGoogle())
            : nothing,
      },
      {
        id: "discord",
        name: "Discord",
        detail: discordName,
        linked: user.discord !== undefined,
        icon: html`<span
          class="flex size-10 items-center justify-center rounded-lg bg-[#5865F2]"
          ><img
            src=${assetUrl("images/DiscordLogo.svg")}
            alt=""
            aria-hidden="true"
            class="size-6"
        /></span>`,
        action:
          user.discord !== undefined
            ? this.unlinkButton(canUnlinkDiscord(user))
            : // A desktop app too old to keep Discord's sign-in in its
              // window could not complete the link.
              isDesktopShell() && !desktopDiscordLink()
              ? nothing
              : this.linkButton("discord", () => this.handleLinkDiscord()),
      },
      {
        id: "steam",
        name: "Steam",
        detail: user.steam?.personaName ?? null,
        linked: user.steam !== undefined,
        icon: html`<span
          class="flex size-10 items-center justify-center rounded-lg bg-[#171a21] text-white"
          >${steamGlyph("size-5")}</span
        >`,
        // Linking Steam is permanent and has its own warning, on the account
        // page; nothing to do from here.
        action: nothing,
      },
    ];
  }

  private renderRow(row: ProviderRow): TemplateResult {
    return html`<li
      data-linked-provider=${row.id}
      data-linked=${row.linked ? "true" : "false"}
      class="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0 sm:flex-nowrap"
    >
      ${row.icon}
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="font-semibold text-white" translate="no">${row.name}</span>
        ${row.detail !== null
          ? html`<span class="truncate text-sm text-white/60" translate="no"
              >${row.detail}</span
            >`
          : nothing}
      </div>
      ${row.linked
        ? html`<span
            data-linked-badge
            class="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-200"
            >${checkGlyph}${translateText(
              "user_setting.linked_status_linked",
            )}</span
          >`
        : html`<span
            data-linked-badge
            class="inline-flex shrink-0 items-center rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-white/55"
            >${translateText("user_setting.linked_status_not_linked")}</span
          >`}
      ${row.action}
    </li>`;
  }

  private linkButton(provider: Provider, onClick: () => void): TemplateResult {
    return html`<button
      type="button"
      data-link-provider=${provider}
      class="${BUTTON_CLASS} border-white/20 bg-white/10 text-white hover:bg-white/20"
      @click=${onClick}
    >
      ${translateText("user_setting.linked_link")}
    </button>`;
  }

  private unlinkButton(allowed: boolean): TemplateResult {
    return html`<button
      type="button"
      data-unlink-discord
      aria-label=${translateText("user_setting.unlink_discord_title")}
      aria-describedby=${allowed ? nothing : "linked-discord-only-login"}
      title=${allowed
        ? translateText("user_setting.unlink_discord_title")
        : translateText("user_setting.unlink_discord_only_login")}
      ?disabled=${!allowed || this.unlinking}
      class="${BUTTON_CLASS} border-red-400/40 bg-red-500/10 text-red-200 hover:bg-red-500/25"
      @click=${() => void this.handleUnlinkDiscord()}
    >
      ${translateText("user_setting.unlink_discord")}
    </button>`;
  }

  private async handleUnlinkDiscord(): Promise<void> {
    const account = this.account;
    if (account === null || this.unlinking) return;
    if (!canUnlinkDiscord(account.user)) return;
    const confirmed = await showInGameConfirm(
      translateText("user_setting.unlink_discord_confirm"),
      {
        heading: translateText("user_setting.unlink_discord_title"),
        confirmText: translateText("user_setting.unlink_discord"),
      },
    );
    if (!confirmed) return;
    this.unlinking = true;
    const result = await unlinkDiscord();
    this.unlinking = false;
    if (result !== "ok") {
      showToast(translateText(UNLINK_FAILURE_KEYS[result]), "red", 5000);
      return;
    }
    showToast(translateText("user_setting.unlink_discord_success"), "green");
    // Everything that shows the account (this list, the Discord card, the
    // nav avatar) follows the broadcast.
    invalidateUserMe();
    const fresh = await getUserMe();
    if (fresh === false) return;
    document.dispatchEvent(
      new CustomEvent("userMeResponse", {
        detail: fresh,
        bubbles: true,
        cancelable: true,
      }),
    );
  }

  private async handleLinkDiscord(): Promise<void> {
    if (!(await linkDiscord())) {
      await showInGameAlert(translateText("account_modal.link_discord_failed"));
    }
  }

  private async handleLinkGoogle(): Promise<void> {
    if (!(await linkGoogle())) {
      await showInGameAlert(translateText("account_modal.link_google_failed"));
    }
  }
}

/** Email updates, two-step sign-in and account deletion. */
@customElement("account-manage-panel")
export class AccountManagePanel extends SessionPanel {
  /** Dismiss the delete confirmation, which portals to document.body. */
  public closeDialogs(): void {
    this.querySelector<AccountSettingsPanel>(
      "account-settings-panel",
    )?.closeDialogs();
  }

  render() {
    const account = this.account;
    if (account === null) return nothing;
    return html`<account-settings-panel
      .player=${account.player}
      .user=${account.user}
    ></account-settings-panel>`;
  }
}
